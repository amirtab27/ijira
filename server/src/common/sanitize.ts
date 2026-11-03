import sanitizeHtml from 'sanitize-html';

/**
 * Rich text is stored as HTML, so what we keep is limited to what the editor produces (P-12, OWASP). Scripts, event
 * handlers, styles, forms and unknown protocols are removed; links open safely. The client sanitises again on render.
 */
const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ['p', 'br', 'hr', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'a', 'img', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    span: ['class', 'data-user-id', 'data-mention'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
    code: ['class'],
    pre: ['class'],
    ol: ['start'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, rel: 'noopener noreferrer nofollow', ...(attribs.target ? { target: '_blank' } : {}) } }),
  },
  // Relative image paths are our own attachment URLs; they are allowed through below.
  exclusiveFilter: undefined,
};

export function sanitizeRichText(html: string): string {
  // Own-origin attachment images use a relative path, which the scheme check would drop; keep exactly that shape.
  const kept: string[] = [];
  const masked = html.replace(/(<img\b[^>]*?\bsrc=")(\/api\/v1\/attachments\/\d+\/content(?:\?inline=true)?)(")/gi, (_m, a: string, url: string, c: string) => {
    kept.push(url);
    return `${a}https://ijira.invalid/__keep${kept.length - 1}__${c}`;
  });
  const clean = sanitizeHtml(masked, OPTIONS);
  return clean.replace(/https:\/\/ijira\.invalid\/__keep(\d+)__/g, (_m, i: string) => kept[Number(i)]);
}
