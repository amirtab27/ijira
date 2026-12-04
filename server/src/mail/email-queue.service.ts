import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import { createTransport, Transporter } from 'nodemailer';
import { mailConfig, MailConfig } from '../config';
import { DATABASE, Database } from '../db/database.module';
import { SettingsService } from '../settings/settings.service';
import { MAIL_EVENTS, mailEventEnabled, MailItem } from './mail-events';
import { cleanLine, safeAddress } from './mail-text';

const TICK_MS = 5_000;
const SEND_BATCH = 20;
/** Minutes to wait after each failed attempt; the last step repeats. */
const BACKOFF_MINUTES = [1, 5, 15, 60, 180, 360, 720];

export type SendOutcome = { sent: boolean; error: string | null };

/**
 * BE-18. Email never runs in a request: the action writes an event row in its own transaction and returns. A runner in this
 * process turns waiting events into one message per person and event (after the batch delay) and sends the outbox with
 * retries. Both tables are in the database, so a restart or a down SMTP server loses nothing and slows nobody.
 */
@Injectable()
export class EmailQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Email');
  private timer: NodeJS.Timeout | null = null;
  private current: Promise<unknown> = Promise.resolve();
  private transport: { key: string; t: Transporter } | null = null;

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly settings: SettingsService,
  ) {}

  async onModuleInit() {
    if (!mailConfig()) return;
    try {
      // A message being sent when the server stopped goes round again.
      await this.db.updateTable('email_outbox').set({ status: 'pending' }).where('status', '=', 'sending').execute();
    } catch {
      return; // No database while the OpenAPI document is generated.
    }
    this.timer = setInterval(() => void this.tick().catch((e) => this.logger.error(`Email run failed: ${e instanceof Error ? e.message : String(e)}`)), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.transport?.t.close();
  }

  // ---------- Raising an event (inside the caller's transaction) ----------

  /**
   * Waits for the batch delay, then goes out with the rest of that person's events. Nobody is mailed about their own action,
   * and people with no address, deactivated or deleted people are left out. Does nothing when email is off or the event is not
   * one that sends mail.
   */
  async raise(db: Database, e: { userIds: number[]; actorId: number; event: string; workItemId: number; detail?: Record<string, unknown> }): Promise<void> {
    const cfg = mailConfig();
    if (!cfg || !mailEventEnabled(e.event)) return;
    const ids = [...new Set(e.userIds)].filter((id) => id !== e.actorId);
    if (ids.length === 0) return;
    const eligible = await db.selectFrom('users').select('id').where('id', 'in', ids).where('active', '=', true).where('deleted_at', 'is', null).where('email', 'is not', null).execute();
    if (eligible.length === 0) return;
    await db
      .insertInto('email_events')
      .values(eligible.map((u) => ({ user_id: u.id, event: e.event, work_item_id: e.workItemId, actor_id: e.actorId, detail: e.detail ? JSON.stringify(e.detail) : null, send_after: sql<Date>`now() + make_interval(secs => ${cfg.batchDelaySeconds}::int)` })))
      .execute();
  }

  // ---------- The runner ----------

  /** One pass: waiting events become messages, then due messages are sent. Passes never overlap: a call made during one waits its turn. */
  tick(): Promise<{ batched: number; sent: number; failed: number }> {
    const run = this.current.then(async () => {
      const cfg = mailConfig();
      if (!cfg) return { batched: 0, sent: 0, failed: 0 };
      const batched = await this.batch(cfg);
      const { sent, failed } = await this.deliver(cfg);
      return { batched, sent, failed };
    });
    this.current = run.catch(() => undefined);
    return run;
  }

  /** Everything waiting for a person and event, once the first of it has waited long enough, becomes one message. */
  private async batch(cfg: MailConfig): Promise<number> {
    const due = await sql<{ user_id: number; event: string }>`
      SELECT user_id, event FROM email_events WHERE done_at IS NULL GROUP BY user_id, event HAVING min(send_after) <= now()`.execute(this.db);
    const product = await this.settings.getProductName();
    let made = 0;
    for (const { user_id, event } of due.rows) {
      const spec = MAIL_EVENTS[event];
      await this.db.transaction().execute(async (trx) => {
        const events = await trx.selectFrom('email_events').selectAll().where('user_id', '=', user_id).where('event', '=', event).where('done_at', 'is', null).orderBy('id').forUpdate().skipLocked().execute();
        if (events.length === 0) return;
        const finish = (outboxId: number | null) => trx.updateTable('email_events').set({ done_at: sql`now()`, outbox_id: outboxId }).where('id', 'in', events.map((x) => x.id)).execute();
        const user = await trx.selectFrom('users').select(['id', 'name', 'email', 'active']).where('id', '=', user_id).where('deleted_at', 'is', null).executeTakeFirst();
        const to = user?.active ? safeAddress(user.email) : null;
        if (!spec || !spec.enabledByDefault || !to || !user) return void (await finish(null));
        const items = await this.items(trx, user_id, event, events.map((x) => ({ itemId: x.work_item_id, actorId: x.actor_id })));
        if (items.length === 0) return void (await finish(null)); // gone, hidden or handed on again in the meantime
        const mail = spec.render({ product, recipient: user.name, baseUrl: cfg.baseUrl, items });
        const row = await trx.insertInto('email_outbox').values({ event, user_id, to_address: to, subject: mail.subject, body_text: mail.text, body_html: mail.html }).returning('id').executeTakeFirstOrThrow();
        await finish(row.id);
        made++;
      });
    }
    return made;
  }

  /** The items still worth telling this person about: still theirs, not deleted or archived, in a space they can browse (P-14). */
  private async items(db: Database, userId: number, event: string, refs: { itemId: number | null; actorId: number | null }[]): Promise<MailItem[]> {
    const ids = [...new Set(refs.flatMap((r) => (r.itemId ? [r.itemId] : [])))];
    if (ids.length === 0) return [];
    const rows = await sql<{ id: number; key: string; summary: string; type: string; priority: string | null; status: string; space: string }>`
      SELECT i.id, i.key, i.summary, t.name AS type, p.name AS priority, s.name AS status, sp.name AS space
      FROM work_items i JOIN work_types t ON t.id = i.type_id JOIN statuses s ON s.id = i.status_id JOIN spaces sp ON sp.id = i.space_id
      LEFT JOIN priorities p ON p.id = i.priority_id
      WHERE i.id = ANY(${ids}::int[]) AND i.deleted_at IS NULL AND i.archived_at IS NULL AND sp.deleted_at IS NULL AND sp.archived_at IS NULL
        AND (${event} <> 'assigned' OR i.assignee_id = ${userId}::int)
        AND EXISTS (
          SELECT 1 FROM space_members m JOIN space_permissions sp2 ON sp2.space_id = m.space_id AND sp2.role_id = m.role_id AND sp2.permission = 'browse_space'
          WHERE m.space_id = i.space_id AND m.user_id = ${userId}::int)
      ORDER BY i.id`.execute(db);
    const byItem = new Map(refs.filter((r) => r.itemId).map((r) => [r.itemId!, r.actorId]));
    const actorIds = [...new Set([...byItem.values()].filter((a): a is number => a !== null))];
    const actors = new Map((actorIds.length ? await db.selectFrom('users').select(['id', 'name']).where('id', 'in', actorIds).execute() : []).map((a) => [a.id, a.name]));
    return rows.rows.map((r) => ({ key: r.key, summary: r.summary, workType: r.type, priority: r.priority, status: r.status, space: r.space, actor: actors.get(byItem.get(r.id) ?? -1) ?? 'Someone' }));
  }

  private transporter(cfg: MailConfig): Transporter {
    const key = JSON.stringify([cfg.host, cfg.port, cfg.secure, cfg.user, cfg.password]);
    if (this.transport?.key !== key) {
      this.transport?.t.close();
      // Timeouts keep a dead server from holding the runner for long.
      this.transport = {
        key,
        t: createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: cfg.user ? { user: cfg.user, pass: cfg.password ?? '' } : undefined, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 }),
      };
    }
    return this.transport.t;
  }

  private async deliver(cfg: MailConfig): Promise<{ sent: number; failed: number }> {
    let sent = 0;
    let failed = 0;
    for (let n = 0; n < SEND_BATCH; n++) {
      const row = await this.db.transaction().execute(async (trx) => {
        const r = await trx.selectFrom('email_outbox').selectAll().where('status', '=', 'pending').where('next_attempt_at', '<=', sql<Date>`now()`).orderBy('id').limit(1).forUpdate().skipLocked().executeTakeFirst();
        if (!r) return null;
        await trx.updateTable('email_outbox').set({ status: 'sending', attempts: r.attempts + 1 }).where('id', '=', r.id).execute();
        return { ...r, attempts: r.attempts + 1 };
      });
      if (!row) break;
      const outcome = await this.send(cfg, { to: row.to_address, subject: row.subject, text: row.body_text, html: row.body_html });
      if (outcome.sent) {
        sent++;
        await this.db.updateTable('email_outbox').set({ status: 'sent', sent_at: sql`now()`, last_error: null, message_id: outcome.messageId }).where('id', '=', row.id).execute();
      } else if (row.attempts >= cfg.maxAttempts) {
        failed++;
        await this.db.updateTable('email_outbox').set({ status: 'failed', last_error: outcome.error }).where('id', '=', row.id).execute();
        this.logger.warn(`Email ${row.id} to ${row.to_address} given up after ${row.attempts} attempts: ${outcome.error}`);
      } else {
        const wait = BACKOFF_MINUTES[Math.min(row.attempts - 1, BACKOFF_MINUTES.length - 1)];
        await this.db.updateTable('email_outbox').set({ status: 'pending', last_error: outcome.error, next_attempt_at: sql<Date>`now() + make_interval(mins => ${wait}::int)` }).where('id', '=', row.id).execute();
      }
    }
    return { sent, failed };
  }

  /** One SMTP send. Never throws: the error text, cut and cleaned, is the outcome. */
  async send(cfg: MailConfig, mail: { to: string; subject: string; text: string; html: string }): Promise<SendOutcome & { messageId: string | null }> {
    try {
      const info = await this.transporter(cfg).sendMail({ from: cfg.from, to: mail.to, subject: cleanLine(mail.subject, 250), text: mail.text, html: mail.html });
      if (info.rejected?.length) return { sent: false, error: cleanLine(`Rejected: ${info.rejected.join(', ')}`, 300), messageId: null };
      return { sent: true, error: null, messageId: info.messageId ?? null };
    } catch (e) {
      return { sent: false, error: cleanLine(e instanceof Error ? e.message : String(e), 300), messageId: null };
    }
  }

  // ---------- For the admin screen ----------

  async status() {
    const cfg = mailConfig();
    const counts = await this.db.selectFrom('email_outbox').select(['status', sql<number>`count(*)::int`.as('n')]).groupBy('status').execute();
    const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
    const waiting = await this.db.selectFrom('email_events').select(sql<number>`count(*)::int`.as('n')).where('done_at', 'is', null).executeTakeFirstOrThrow();
    const last = await this.db.selectFrom('email_outbox').select('last_error').where('last_error', 'is not', null).orderBy('id', 'desc').limit(1).executeTakeFirst();
    return { cfg, waiting: waiting.n, pending: n('pending') + n('sending'), sent: n('sent'), failed: n('failed'), lastError: last?.last_error ?? null };
  }

  /** Sends one message now, outside the queue, so an admin sees at once whether the settings work. */
  async sendTest(to: string): Promise<SendOutcome> {
    const cfg = mailConfig();
    if (!cfg) return { sent: false, error: 'Email is off: MAIL_HOST is not set.' };
    const address = safeAddress(to);
    if (!address) return { sent: false, error: 'That is not an email address.' };
    const product = await this.settings.getProductName();
    const text = `This is a test message from ${product}. If you can read it, email is set up.\n`;
    const html = `<p style="font-family:Arial,sans-serif;font-size:14px;">This is a test message from <strong>${product.replace(/[&<>"']/g, '')}</strong>. If you can read it, email is set up.</p>`;
    const { sent, error } = await this.send(cfg, { to: address, subject: `[${cleanLine(product, 60)}] Test message`, text, html });
    return { sent, error };
  }
}
