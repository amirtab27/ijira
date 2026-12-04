/** Everything that reaches an email goes through here (OWASP, P-12): people's words are text, never markup or headers. */

const CONTROL = new RegExp('[' + ['\\u0000-\\u001f', '\\u007f-\\u009f', '\\u2028\\u2029', '\\u202a-\\u202e', '\\u2066-\\u2069'].join('') + ']', 'g');

/** One line of plain text: no control or bidirectional characters, no line breaks, collapsed spaces, cut to `max`. */
export function cleanLine(value: unknown, max = 200): string {
  const text = String(value ?? '').replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' })[c]!);
}

/** An address a message may be sent to: one mailbox, no list, no display name, no control characters (header injection). */
export function safeAddress(value: unknown): string | null {
  const v = String(value ?? '').trim();
  if (v.length === 0 || v.length > 254 || /[\s,;<>()"\\\u0000-\u001f]/.test(v)) return null;
  return /^[^@]+@[^@]+\.[^@]+$|^[^@]+@localhost$/.test(v) ? v : null;
}

/** A link we build ourselves: the configured base and a key we validated, nothing from the work item. */
export function itemLink(baseUrl: string, key: string): string | null {
  return /^[A-Za-z]{2,10}-\d{1,9}$/.test(key) ? `${baseUrl}/browse/${key.toUpperCase()}` : null;
}
