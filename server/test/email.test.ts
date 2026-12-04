import { sql } from 'kysely';
import { SMTPServer } from 'smtp-server';
import { simpleParser, ParsedMail } from 'mailparser';
import request from 'supertest';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmailQueueService } from '../src/mail/email-queue.service';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent; username: string };

/** A real SMTP server on a local port that keeps what it is given, and can be told to refuse. */
class FakeSmtp {
  readonly mails: ParsedMail[] = [];
  refuse = 0;
  private server: SMTPServer | null = null;
  port = 0;
  async start(port = 0) {
    this.server = new SMTPServer({
      authOptional: true,
      disabledCommands: ['STARTTLS'],
      onData: (stream, _session, callback) => {
        const chunks: Buffer[] = [];
        stream.on('data', (c) => chunks.push(c));
        stream.on('end', () => {
          if (this.refuse > 0) {
            this.refuse--;
            return callback(Object.assign(new Error('451 Try again later'), { responseCode: 451 }));
          }
          void simpleParser(Buffer.concat(chunks)).then((m) => {
            this.mails.push(m);
            callback();
          });
        });
      },
    });
    await new Promise<void>((resolve) => this.server!.listen(port, '127.0.0.1', resolve));
    this.port = (this.server.server.address() as AddressInfo).port;
  }
  stop() {
    return new Promise<void>((resolve) => (this.server ? this.server.close(() => resolve()) : resolve()));
  }
}

const KEYS = ['MAIL_HOST', 'MAIL_PORT', 'MAIL_SECURE', 'MAIL_USER', 'MAIL_PASSWORD', 'MAIL_FROM', 'MAIL_BASE_URL', 'MAIL_BATCH_DELAY_SECONDS', 'MAIL_MAX_ATTEMPTS'];

/** BE-18: assignment email through a queue that never slows or loses anything. */
describe('email notifications (BE-18)', () => {
  const saved: Record<string, string | undefined> = {};
  let smtp: FakeSmtp;
  let h: H;
  let queue: EmailQueueService;
  let admin: Person;
  let boss: Person;
  let dev: Person;
  let other: Person;
  let key = '';
  let typeId = 0;
  const stamp = Date.now().toString(36);
  let counter = 0;

  const setMail = (extra: Record<string, string> = {}) => {
    for (const k of KEYS) delete process.env[k];
    Object.assign(process.env, { MAIL_HOST: '127.0.0.1', MAIL_PORT: String(smtp.port), MAIL_FROM: 'iJIRA Test <no-reply@ijira.test>', MAIL_BASE_URL: 'https://jira.example.test/', MAIL_BATCH_DELAY_SECONDS: '0', MAIL_MAX_ATTEMPTS: '3', ...extra });
  };
  const item = async (summary = `Task ${stamp}${++counter}`) => (await boss.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: typeId, summary }).expect(201)).body.key as string;
  const assign = (who: Person, itemKey: string, assigneeId: number | null) => who.agent.patch(`/api/v1/work-items/${itemKey}`).send({ assigneeId }).expect(200);
  const eventsFor = (userId: number) => h.db.selectFrom('email_events').selectAll().where('user_id', '=', userId).orderBy('id').execute();
  const outbox = (to: string) => h.db.selectFrom('email_outbox').selectAll().where('to_address', '=', to).orderBy('id').execute();
  const addressOf = async (p: Person) => (await h.db.selectFrom('users').select('email').where('id', '=', p.id).executeTakeFirstOrThrow()).email!;

  beforeAll(async () => {
    for (const k of KEYS) saved[k] = process.env[k];
    for (const k of KEYS) delete process.env[k];
    smtp = new FakeSmtp();
    await smtp.start();
    h = await createHarness();
    queue = h.app.get(EmailQueueService);
    admin = { ...(await h.person('admin')), username: '' };
    boss = { ...(await h.person()), username: '' };
    dev = { ...(await h.person('user', 'Dana Dev')), username: '' };
    other = { ...(await h.person('user', 'Otto Other')), username: '' };
    key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: key, key }).expect(201);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const adminRole = roles.find((r) => r.name === 'Administrator')!.id;
    const memberRole = roles.find((r) => r.name === 'Member')!.id;
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [boss.id], roleId: adminRole }).expect(204);
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [dev.id, other.id], roleId: memberRole }).expect(204);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    typeId = types.find((t) => t.name === 'Task')!.id;
  }, 120_000);

  afterAll(async () => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    await h.app.close();
    await smtp.stop();
  });

  it('does nothing while MAIL_HOST is unset: no event, no message', async () => {
    const k = await item();
    await assign(boss, k, dev.id);
    expect(await eventsFor(dev.id)).toEqual([]);
    expect(await queue.tick()).toEqual({ batched: 0, sent: 0, failed: 0 });
  });

  it('emails the new assignee once, with a clean message', async () => {
    setMail();
    const k = await item('Fix the sign-in timeout');
    const t0 = Date.now();
    await assign(boss, k, dev.id);
    // The action only wrote a row: nothing was sent from inside the request.
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(smtp.mails).toHaveLength(0);
    expect((await eventsFor(dev.id)).filter((e) => e.done_at === null)).toHaveLength(1);
    expect(await queue.tick()).toMatchObject({ batched: 1, sent: 1, failed: 0 });
    const mail = smtp.mails[smtp.mails.length - 1];
    expect(mail.to).toMatchObject({ text: await addressOf(dev) });
    expect(mail.from?.value).toEqual([{ name: 'iJIRA Test', address: 'no-reply@ijira.test' }]);
    expect(mail.subject).toBe(`[iJIRA] ${(await h.db.selectFrom('users').select('name').where('id', '=', boss.id).executeTakeFirstOrThrow()).name} assigned ${k} to you: Fix the sign-in timeout`);
    expect(mail.text).toContain('Hi Dana Dev,');
    expect(mail.text).toContain(`https://jira.example.test/browse/${k}`);
    expect(String(mail.html)).toContain(`href="https://jira.example.test/browse/${k}"`);
    expect(String(mail.html)).toContain('Fix the sign-in timeout');
    // Nothing is sent twice.
    expect(await queue.tick()).toEqual({ batched: 0, sent: 0, failed: 0 });
    const rows = await outbox(await addressOf(dev));
    expect(rows[rows.length - 1]).toMatchObject({ status: 'sent', attempts: 1, event: 'assigned' });
  });

  it('never emails people about their own action, and leaves out people it cannot mail', async () => {
    setMail();
    const before = (await eventsFor(boss.id)).length;
    await assign(boss, await item(), boss.id);
    expect((await eventsFor(boss.id)).length).toBe(before);
    // A deactivated person cannot be assigned, but an address that is not one is skipped at send time, with the event closed.
    const k = await item();
    await h.db.updateTable('users').set({ email: 'not an address' }).where('id', '=', other.id).execute();
    try {
      await assign(boss, k, other.id);
      const mails = smtp.mails.length;
      expect(await queue.tick()).toMatchObject({ batched: 0, sent: 0 });
      expect(smtp.mails.length).toBe(mails);
      expect((await eventsFor(other.id)).every((e) => e.done_at !== null && e.outbox_id === null)).toBe(true);
    } finally {
      await h.db.updateTable('users').set({ email: `${(await h.db.selectFrom('users').select('username').where('id', '=', other.id).executeTakeFirstOrThrow()).username}@example.test` }).where('id', '=', other.id).execute();
    }
  });

  it('holds a burst for the batch delay and sends one email listing it', async () => {
    setMail({ MAIL_BATCH_DELAY_SECONDS: '60' });
    const mine = dev.id;
    const keys = [await item('First of three'), await item('Second of three'), await item('Third of three')];
    for (const k of keys) await assign(boss, k, mine);
    const sentBefore = smtp.mails.length;
    // Still inside the delay: nothing is made or sent.
    expect(await queue.tick()).toEqual({ batched: 0, sent: 0, failed: 0 });
    expect(smtp.mails.length).toBe(sentBefore);
    await h.db.updateTable('email_events').set({ send_after: sql<Date>`now() - interval '1 second'` }).where('user_id', '=', mine).where('done_at', 'is', null).execute();
    expect(await queue.tick()).toMatchObject({ batched: 1, sent: 1 });
    expect(smtp.mails.length).toBe(sentBefore + 1);
    const mail = smtp.mails[smtp.mails.length - 1];
    expect(mail.subject).toBe('[iJIRA] 3 work items were assigned to you');
    for (const k of keys) expect(mail.text).toContain(k);
    expect(mail.text).toContain('Second of three');
  });

  it('keeps people apart, and drops what is no longer theirs by the time it goes out', async () => {
    setMail({ MAIL_BATCH_DELAY_SECONDS: '60' });
    const a = await item('Handed on');
    const b = await item('Kept by Dana');
    await assign(boss, a, dev.id);
    await assign(boss, b, dev.id);
    await assign(boss, await item('For Otto'), other.id);
    await assign(boss, a, other.id); // handed to Otto before anything went out
    await h.db.updateTable('email_events').set({ send_after: sql<Date>`now() - interval '1 second'` }).where('done_at', 'is', null).execute();
    const before = smtp.mails.length;
    expect(await queue.tick()).toMatchObject({ batched: 2, sent: 2 });
    const fresh = smtp.mails.slice(before);
    const toDana = fresh.find((m) => m.to && 'text' in m.to && m.to.text.includes((m.to as { text: string }).text) && m.text?.includes('Hi Dana Dev'))!;
    expect(toDana.text).toContain(b);
    expect(toDana.text).not.toContain(a);
    const toOtto = fresh.find((m) => m.text?.includes('Hi Otto Other'))!;
    expect(toOtto.text).toContain(a);
  });

  it('puts only escaped text in the message and keeps headers clean', async () => {
    setMail();
    const evil = '<script>alert(1)</script> & "quotes" <img src=x onerror=alert(2)>';
    const k = await item(evil);
    await h.db.updateTable('users').set({ name: 'Eve\r\nBcc: evil@example.test <b>x</b>' }).where('id', '=', boss.id).execute();
    try {
      await assign(boss, k, dev.id);
      const before = smtp.mails.length;
      expect(await queue.tick()).toMatchObject({ sent: 1 });
      const mail = smtp.mails[before];
      expect(mail.subject).not.toMatch(/[\r\n]/);
      expect(mail.subject).toContain('Eve Bcc: evil@example.test <b>x</b> assigned');
      expect(mail.headers.get('bcc')).toBeUndefined();
      expect(mail.to).toMatchObject({ value: [{ address: await addressOf(dev) }] });
      const html = String(mail.html);
      expect(html).not.toContain('<script');
      expect(html).not.toContain('<img');
      expect(html).not.toContain('onerror=alert(2)>');
      expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;');
      // The plain-text part carries the words as written, on one line.
      expect(mail.text).toContain(evil);
    } finally {
      await h.db.updateTable('users').set({ name: 'Boss person' }).where('id', '=', boss.id).execute();
    }
  });

  it('never blocks the action when SMTP is down, retries with backoff, and delivers when it is back', async () => {
    setMail();
    await smtp.stop();
    const k = await item('Sent while the mail server is down');
    const t0 = Date.now();
    await assign(boss, k, dev.id); // the user's action is not affected
    expect(Date.now() - t0).toBeLessThan(3000);
    const first = await queue.tick();
    expect(first).toMatchObject({ batched: 1, sent: 0, failed: 0 });
    let row = (await outbox(await addressOf(dev))).pop()!;
    expect(row).toMatchObject({ status: 'pending', attempts: 1 });
    expect(row.last_error).toBeTruthy();
    // The first retry waits a minute (judged on the database's clock, which can differ from this machine's).
    const wait = (await sql<{ s: number }>`SELECT extract(epoch FROM (${row.next_attempt_at}::timestamptz - now()))::float8 AS s`.execute(h.db)).rows[0].s;
    expect(wait).toBeGreaterThan(30);
    expect(wait).toBeLessThanOrEqual(61);
    // Not due yet: another pass leaves it alone.
    expect(await queue.tick()).toMatchObject({ sent: 0, failed: 0 });
    expect((await outbox(await addressOf(dev))).pop()!.attempts).toBe(1);
    // The server returns on the same port; the message goes out on the next attempt.
    await smtp.start(smtp.port);
    await h.db.updateTable('email_outbox').set({ next_attempt_at: sql<Date>`now() - interval '1 second'` }).where('id', '=', row.id).execute();
    const before = smtp.mails.length;
    expect(await queue.tick()).toMatchObject({ sent: 1 });
    expect(smtp.mails.length).toBe(before + 1);
    row = (await outbox(await addressOf(dev))).pop()!;
    expect(row).toMatchObject({ status: 'sent', attempts: 2, last_error: null });
  });

  it('gives up after the maximum number of attempts and keeps the message', async () => {
    setMail({ MAIL_MAX_ATTEMPTS: '2' });
    smtp.refuse = 10;
    const k = await item('Always refused');
    await assign(boss, k, dev.id);
    await queue.tick();
    const id = (await outbox(await addressOf(dev))).pop()!.id;
    await h.db.updateTable('email_outbox').set({ next_attempt_at: sql<Date>`now() - interval '1 second'` }).where('id', '=', id).execute();
    expect(await queue.tick()).toMatchObject({ sent: 0, failed: 1 });
    const row = (await outbox(await addressOf(dev))).pop()!;
    expect(row).toMatchObject({ status: 'failed', attempts: 2 });
    expect(row.last_error).toContain('451');
    smtp.refuse = 0;
    expect(await queue.tick()).toEqual({ batched: 0, sent: 0, failed: 0 });
  });

  it('loses nothing on a restart: waiting events and a message caught mid-send are picked up by a new server', async () => {
    setMail({ MAIL_BATCH_DELAY_SECONDS: '60' });
    const k = await item('Survives a restart');
    await assign(boss, k, dev.id);
    await h.db.updateTable('email_events').set({ send_after: sql<Date>`now() - interval '1 second'` }).where('user_id', '=', dev.id).where('done_at', 'is', null).execute();
    // A message the old process had claimed when it stopped.
    const stuck = await h.db.insertInto('email_outbox').values({ event: 'assigned', user_id: dev.id, to_address: await addressOf(dev), subject: 'Caught mid-send', body_text: 'Caught mid-send', body_html: '<p>Caught mid-send</p>', status: 'sending', attempts: 1 }).returning('id').executeTakeFirstOrThrow();
    const second = await createHarness();
    try {
      // Starting the new server put the message that was mid-send back in the queue.
      expect((await h.db.selectFrom('email_outbox').select('status').where('id', '=', stuck.id).executeTakeFirstOrThrow()).status).toBe('pending');
      const fresh = second.app.get(EmailQueueService);
      const before = smtp.mails.length;
      expect(await fresh.tick()).toMatchObject({ batched: 1, sent: 2 });
      expect(smtp.mails.length).toBe(before + 2);
      expect(smtp.mails.map((m) => m.subject)).toEqual(expect.arrayContaining(['Caught mid-send', expect.stringContaining('Survives a restart')]));
    } finally {
      await second.app.close();
    }
  });

  it('shows admins the settings and queue, and sends a test message', async () => {
    setMail({ MAIL_PASSWORD: 'hunter2', MAIL_USER: 'mailer' });
    const status = (await admin.agent.get('/api/v1/settings/email').expect(200)).body;
    expect(status).toMatchObject({ enabled: true, host: '127.0.0.1', port: smtp.port, from: 'iJIRA Test <no-reply@ijira.test>', events: ['assigned'], batchDelaySeconds: 0 });
    expect(JSON.stringify(status)).not.toContain('hunter2');
    expect(status.sent).toBeGreaterThan(0);
    expect(status.failed).toBeGreaterThanOrEqual(1);
    await dev.agent.get('/api/v1/settings/email').expect(403);
    await dev.agent.post('/api/v1/settings/email/test').send({ to: 'x@example.test' }).expect(403);
    await request(h.app.getHttpServer()).get('/api/v1/settings/email').expect(401);
    setMail();
    const before = smtp.mails.length;
    expect((await admin.agent.post('/api/v1/settings/email/test').send({ to: 'asha@example.test' }).expect(200)).body).toEqual({ sent: true, error: null });
    expect(smtp.mails.length).toBe(before + 1);
    expect(smtp.mails[before].subject).toBe('[iJIRA] Test message');
    const bad = (await admin.agent.post('/api/v1/settings/email/test').send({ to: 'a b@example.test' }).expect(200)).body;
    expect(bad).toEqual({ sent: false, error: 'That is not an email address.' });
    await admin.agent.post('/api/v1/settings/email/test').send({}).expect(400);
    // A server that is down is an answer, not an error.
    await smtp.stop();
    const down = (await admin.agent.post('/api/v1/settings/email/test').send({ to: 'asha@example.test' }).expect(200)).body;
    expect(down.sent).toBe(false);
    expect(down.error).toBeTruthy();
    await smtp.start(smtp.port);
    delete process.env.MAIL_HOST;
    expect((await admin.agent.get('/api/v1/settings/email')).body).toMatchObject({ enabled: false, host: null });
    expect((await admin.agent.post('/api/v1/settings/email/test').send({ to: 'asha@example.test' }).expect(200)).body).toEqual({ sent: false, error: 'Email is off: MAIL_HOST is not set.' });
  });
});
