import { escapeHtml, itemLink } from './mail-text';
import { cleanLine } from './mail-text';

/**
 * The events that can send email (BE-18). Adding one means adding it here, with a renderer, and having whatever raises
 * the in-app notification say so; nothing else changes. Only "assigned" is on, and there are no per-person or per-space
 * settings: `enabledByDefault` is the whole policy.
 */
export type MailItem = { key: string; summary: string; workType: string; priority: string | null; status: string; space: string; actor: string };

export type RenderedMail = { subject: string; text: string; html: string };

export type MailEventSpec = {
  enabledByDefault: boolean;
  /** One message for everything of this event waiting for one person. */
  render: (input: { product: string; recipient: string; baseUrl: string; items: MailItem[] }) => RenderedMail;
};

const ACCENT = '#0c66e4';

/** The shared frame: a plain, narrow layout that survives mail clients (tables, inline styles, no images or scripts). */
export function frame(product: string, title: string, bodyHtml: string, footer: string): string {
  return `<!doctype html><html><body style="margin:0;padding:0;background:#f4f5f7;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;padding:24px 0;"><tr><td align="center">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:560px;max-width:100%;background:#ffffff;border:1px solid #dfe1e6;border-radius:6px;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#172b4d;">
<tr><td style="padding:16px 24px;border-bottom:1px solid #dfe1e6;font-size:16px;font-weight:600;color:${ACCENT};">${escapeHtml(product)}</td></tr>
<tr><td style="padding:24px;"><h1 style="margin:0 0 16px;font-size:18px;line-height:24px;font-weight:600;">${escapeHtml(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #dfe1e6;font-size:12px;line-height:16px;color:#6b778c;">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

function assigned({ product, recipient, baseUrl, items }: Parameters<MailEventSpec['render']>[0]): RenderedMail {
  const many = items.length > 1;
  const first = items[0];
  const subject = cleanLine(many ? `[${product}] ${items.length} work items were assigned to you` : `[${product}] ${first.actor} assigned ${first.key} to you: ${first.summary}`, 150);
  const title = many ? `${items.length} work items were assigned to you` : `${first.actor} assigned a work item to you`;
  const hello = `Hi ${cleanLine(recipient, 80)},`;
  const rows = items
    .map((i) => {
      const link = itemLink(baseUrl, i.key);
      const meta = [i.workType, i.status, i.priority, i.space].filter(Boolean).map((m) => cleanLine(m, 60)).join(' · ');
      const key = link ? `<a href="${escapeHtml(link)}" style="color:${ACCENT};text-decoration:none;font-weight:600;">${escapeHtml(i.key)}</a>` : `<strong>${escapeHtml(i.key)}</strong>`;
      return `<tr><td style="padding:12px 0;border-top:1px solid #ebecf0;">${key} <span style="font-size:15px;">${escapeHtml(cleanLine(i.summary, 200))}</span><br><span style="font-size:12px;color:#6b778c;">${escapeHtml(meta)}${many ? ` · assigned by ${escapeHtml(cleanLine(i.actor, 80))}` : ''}</span></td></tr>`;
    })
    .join('');
  const body = `<p style="margin:0 0 16px;font-size:14px;line-height:20px;">${escapeHtml(hello)}</p><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;
  const textRows = items.map((i) => {
    const link = itemLink(baseUrl, i.key);
    return `${i.key}  ${cleanLine(i.summary, 200)}\n  ${[i.workType, i.status, i.priority, i.space].filter(Boolean).map((m) => cleanLine(m, 60)).join(' · ')}${many ? ` · assigned by ${cleanLine(i.actor, 80)}` : ''}${link ? `\n  ${link}` : ''}`;
  });
  const footer = `You are receiving this because work was assigned to you in ${product}.`;
  return { subject, html: frame(product, title, body, footer), text: `${title}\n\n${hello}\n\n${textRows.join('\n\n')}\n\n--\n${footer}\n` };
}

export const MAIL_EVENTS: Record<string, MailEventSpec> = {
  assigned: { enabledByDefault: true, render: assigned },
};

export const mailEventEnabled = (event: string): boolean => MAIL_EVENTS[event]?.enabledByDefault === true;
