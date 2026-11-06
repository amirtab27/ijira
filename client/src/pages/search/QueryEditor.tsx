import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { Button, Modal, TextArea } from '../../components';
import { t } from '../../i18n';
import { useDebounced } from '../../lib/useDebounced';
import styles from './search.module.css';

type Field = ApiSchemas['IqlFieldDto'];
interface Suggestion { text: string; kind: 'field' | 'operator' | 'value' | 'function' | 'keyword'; detail?: string }

const quoteIfNeeded = (s: string) => (/\s/.test(s) ? `"${s}"` : s);

/** What the caret is after: which suggestions apply (SE-03, search.md 2.2). */
export function contextAt(before: string, fields: Field[]): { kind: 'field' | 'operator' | 'value' | 'connector' | 'orderby'; field?: Field; prefix: string; start: number } {
  const lower = before.toLowerCase();
  const m = before.match(/([^\s()=!~<>,]*)$/);
  const prefix = m ? m[1] : '';
  const start = before.length - prefix.length;
  const head = before.slice(0, start).trimEnd();
  if (/order\s+by$/i.test(head) || /order\s+by\s+[\w."-]+\s*,?$/i.test(head) && /,\s*$/.test(head)) return { kind: 'orderby', prefix, start };
  const words = head.match(/"[^"]*"|\(|\)|!=|!~|>=|<=|[=~<>]|[^\s()=!~<>,]+/g) ?? [];
  const last = words[words.length - 1]?.toLowerCase();
  const find = (name?: string) => fields.find((f) => f.name.toLowerCase() === (name ?? '').replace(/"/g, '').toLowerCase() || f.aliases.some((a) => a.toLowerCase() === (name ?? '').replace(/"/g, '').toLowerCase()));
  if (!last || last === 'and' || last === 'or' || last === 'not' || last === '(') return { kind: 'field', prefix, start };
  const ops = ['=', '!=', '~', '!~', '>', '>=', '<', '<=', 'in', 'is', 'not in', 'was', 'changed'];
  if (ops.includes(last) || last === 'empty' && false) {
    const field = find(words[words.length - 2]);
    return { kind: 'value', field, prefix, start };
  }
  if (find(words[words.length - 1]) && !/\s$/.test(before) === false) return { kind: 'operator', field: find(words[words.length - 1]), prefix, start };
  if (lower.trim().length === 0) return { kind: 'field', prefix, start };
  return { kind: 'connector', prefix, start };
}

/** The Query editor with autocomplete (Ctrl+Space) and Syntax help. */
export function QueryEditor({ value, onChange, error, onRun }: { value: string; onChange: (v: string) => void; error?: string; onRun: () => void }) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [help, setHelp] = useState(false);
  const meta = useQuery({ queryKey: ['iql', 'metadata'], queryFn: () => unwrap(api.GET('/api/v1/iql/metadata')), staleTime: 10 * 60_000, retry: false });
  const fields = meta.data?.fields ?? [];
  const ctx = useMemo(() => contextAt(value.slice(0, caret), fields), [value, caret, fields]);
  const debouncedPrefix = useDebounced(ctx.prefix, 200);
  const values = useQuery({
    queryKey: ['iql', 'values', ctx.field?.name, debouncedPrefix], enabled: open && ctx.kind === 'value' && Boolean(ctx.field), retry: false,
    queryFn: () => unwrap(api.GET('/api/v1/iql/values', { params: { query: { field: ctx.field?.name as string, prefix: debouncedPrefix } } })),
  });

  const suggestions: Suggestion[] = useMemo(() => {
    const p = ctx.prefix.toLowerCase().replace(/"/g, '');
    const starts = (s: string) => s.toLowerCase().startsWith(p);
    if (ctx.kind === 'field') return fields.filter((f) => starts(f.name)).slice(0, 10).map((f) => ({ text: quoteIfNeeded(f.name), kind: 'field' as const, detail: f.custom ? 'custom' : undefined }));
    if (ctx.kind === 'operator' && ctx.field) return ctx.field.operators.filter((o) => starts(o)).map((o) => ({ text: o, kind: 'operator' as const }));
    if (ctx.kind === 'value') {
      const fns = (meta.data?.functions ?? []).filter((f) => (ctx.field?.functions ?? []).includes(f.name) && starts(f.name)).map((f) => ({ text: `${f.name}()`, kind: 'function' as const, detail: f.description }));
      const vals = (values.data?.items ?? []).map((v) => ({ text: quoteIfNeeded(v.value), kind: 'value' as const, detail: v.detail ?? undefined }));
      return [...fns, ...vals].slice(0, 10);
    }
    if (ctx.kind === 'orderby') return fields.filter((f) => f.sortable && starts(f.name)).slice(0, 10).map((f) => ({ text: f.name, kind: 'field' as const }));
    return ['AND', 'OR', 'ORDER BY'].filter((k) => starts(k)).map((k) => ({ text: k, kind: 'keyword' as const }));
  }, [ctx, fields, meta.data, values.data]);

  useEffect(() => setActive(0), [suggestions.length, ctx.kind]);
  const pick = (s: Suggestion) => {
    const next = `${value.slice(0, ctx.start)}${s.text} ${value.slice(caret)}`;
    onChange(next);
    const pos = ctx.start + s.text.length + 1;
    setOpen(false);
    requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(pos, pos); setCaret(pos); });
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.ctrlKey && e.key === ' ') { e.preventDefault(); setCaret(e.currentTarget.selectionStart); setOpen(true); return; }
    if (open && suggestions.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(suggestions.length - 1, a + 1)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(suggestions[active]); return; }
    }
    if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); return; }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onRun(); }
  };
  return (
    <div className={styles.editorBox}>
      <TextArea
        ref={area} label={t('searchPage.queryLabel')} hideLabel rows={2} value={value} placeholder={t('searchPage.placeholder')} style={{ fontFamily: 'var(--font-family-code)' }}
        error={error} helper={<>{t('searchPage.suggestHint')} <button type="button" className={styles.linkButton} onClick={() => setHelp(true)}>{t('searchPage.syntaxHelp')}</button></>}
        aria-controls={open ? `${id}-list` : undefined} aria-autocomplete="list"
        onValueChange={(v) => { onChange(v); setCaret(area.current?.selectionStart ?? v.length); setOpen(true); }} onKeyDown={onKeyDown}
        onKeyUp={(e) => setCaret(e.currentTarget.selectionStart)} onClick={(e) => setCaret(e.currentTarget.selectionStart)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" aria-label={t('searchPage.suggestions')} className={styles.suggestions}>
          {suggestions.length === 0 ? <li role="option" aria-selected="false" aria-disabled="true" className={styles.small} style={{ padding: 8 }}>{t('searchPage.noSuggestions')}</li> : suggestions.map((s, i) => (
            <li key={`${s.kind}:${s.text}`} role="option" aria-selected={i === active} className={`${styles.suggestion} ${i === active ? styles.suggestionActive : ''}`} onMouseDown={(e) => { e.preventDefault(); pick(s); }}>
              <code>{s.text}</code><span className={styles.small}>{t(`searchPage.kind${s.kind[0].toUpperCase()}${s.kind.slice(1)}` as 'searchPage.kindField')}{s.detail ? ` · ${s.detail}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      {help && <SyntaxHelp fields={fields} operators={[...new Set(fields.flatMap((f) => f.operators))]} functions={meta.data?.functions ?? []} onClose={() => setHelp(false)} />}
    </div>
  );
}

function SyntaxHelp({ operators, functions, onClose }: { fields: Field[]; operators: string[]; functions: ApiSchemas['IqlFunctionDto'][]; onClose: () => void }) {
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t('searchPage.helpTitle')} footer={<Button variant="primary" onClick={onClose}>{t('searchPage.close')}</Button>}>
      <div className={styles.form}>
        <section><h3 className={styles.groupLabel}>{t('searchPage.helpShape')}</h3><p>{t('searchPage.helpShapeBody')}</p></section>
        <section><h3 className={styles.groupLabel}>{t('searchPage.helpOperators')}</h3><p><code>{operators.join('  ')}</code></p></section>
        <section><h3 className={styles.groupLabel}>{t('searchPage.helpFunctions')}</h3><ul>{functions.map((f) => <li key={f.name}><code>{f.name}({f.args})</code> – {f.description}</li>)}</ul></section>
        <section><h3 className={styles.groupLabel}>{t('searchPage.helpExamples')}</h3><ul><li><code>{t('searchPage.ex1')}</code></li><li><code>{t('searchPage.ex2')}</code></li><li><code>{t('searchPage.ex3')}</code></li></ul></section>
      </div>
    </Modal>
  );
}
