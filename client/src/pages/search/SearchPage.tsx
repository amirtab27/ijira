import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SearchX, Star } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import { Avatar, Button, Checkbox, EmptyState, Lozenge, MessageBanner, Modal, RadioGroup, Select, Table, TextArea, TextField, useToast, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { formatDate, formatRelativeTime, todayDateOnly } from '../../lib/format';
import { useDebounced } from '../../lib/useDebounced';
import { PriorityGlyph, WorkTypeTile } from '../spaces/shared';
import { itemUrl } from '../workItem/data';
import styles from './search.module.css';

type Row = ApiSchemas['ForYouItemDto'];
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
const PAGE_SIZES = [25, 50, 100];
const quote = (v: string) => `"${v.replace(/"/g, '\\"')}"`;

/** Basic mode builds a query from its controls (SE-02). */
export function buildQuery(c: { text: string; type: string; status: string; mine: boolean }): string {
  const parts: string[] = [];
  if (c.text.trim()) parts.push(`text ~ ${quote(c.text.trim())}`);
  if (c.type.trim()) parts.push(`type = ${quote(c.type.trim())}`);
  if (c.status.trim()) parts.push(`status = ${quote(c.status.trim())}`);
  if (c.mine) parts.push('assignee = currentUser()');
  return `${parts.join(' AND ')}${parts.length ? ' ' : ''}ORDER BY updated DESC`;
}

/** /search (SE-02, SE-03): Basic and Query modes, saved filters (SE-04). */
export function SearchPage() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const mode = params.get('mode') === 'basic' ? 'basic' : 'query';
  const filterId = Number(params.get('filter')) || undefined;
  const urlQuery = params.get('query') ?? '';
  const filter = useQuery({ queryKey: ['filters', filterId], enabled: Boolean(filterId), queryFn: () => unwrap(api.GET('/api/v1/filters/{id}', { params: { path: { id: filterId as number } } })), retry: false });
  usePageTitle(filter.data?.name ?? t('searchPage.page'));

  const [text, setText] = useState(urlQuery || (filter.data?.query ?? ''));
  useEffect(() => { if (filter.data && !urlQuery) setText(filter.data.query); }, [filter.data, urlQuery]);
  const [basic, setBasic] = useState({ text: params.get('text') ?? '', type: '', status: '', mine: false });
  const [run, setRun] = useState<{ query?: string; filterId?: number } | null>(urlQuery ? { query: urlQuery } : params.get('text') ? { query: buildQuery({ text: params.get('text') ?? '', type: '', status: '', mine: false }) } : filterId ? { filterId } : { query: buildQuery({ text: '', type: '', status: '', mine: true }) });
  const [page, setPage] = useState({ limit: 50, offset: 0 });
  const [saving, setSaving] = useState<'new' | null>(null);

  const debounced = useDebounced(text.trim(), 400);
  const validation = useQuery({ queryKey: ['iql', 'validate', debounced], enabled: mode === 'query' && Boolean(debounced), queryFn: () => unwrap(api.POST('/api/v1/iql/validate', { body: { query: debounced } })), retry: false });
  const issue = validation.data && !validation.data.valid ? validation.data.errors[0] : undefined;

  const results = useQuery({
    queryKey: ['search', 'results', run, page], enabled: run !== null, retry: false, placeholderData: (p) => p,
    queryFn: () => unwrap(api.POST('/api/v1/work-items/search', { body: { ...(run?.filterId ? { filterId: run.filterId } : { query: run?.query ?? '' }), limit: page.limit, offset: page.offset } })),
  });
  const badQuery = results.error instanceof ApiError && results.error.code === 'INVALID_FILTER' ? results.error.fieldErrors[0]?.message ?? results.error.message : undefined;

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const q = mode === 'basic' ? buildQuery(basic) : text.trim();
    if (!q || (mode === 'query' && issue)) return;
    setPage({ ...page, offset: 0 });
    setRun({ query: q });
    setParams((p) => { const n = new URLSearchParams(p); n.set('query', q); n.delete('text'); return n; }, { replace: true });
  };
  const changed = Boolean(filter.data && text.trim() !== filter.data.query);
  const star = useMutation({
    mutationFn: async () => {
      const f = filter.data as ApiSchemas['SavedFilterDto'];
      if (f.starred) await unwrap(api.DELETE('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'filter', id: f.id } } }));
      else await unwrap(api.PUT('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'filter', id: f.id } } }));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['filters'] }),
    onError: () => toast.show({ type: 'error', message: t('filters.actionFailed') }),
  });
  const overwrite = async () => {
    if (!filter.data) return;
    try {
      await unwrap(api.PATCH('/api/v1/filters/{id}', { params: { path: { id: filter.data.id } }, body: { query: text.trim() } }));
      await queryClient.invalidateQueries({ queryKey: ['filters'] });
      toast.show({ type: 'success', message: t('searchPage.saved', { name: filter.data.name }) });
    } catch { toast.show({ type: 'error', message: t('searchPage.saveFailed') }); }
  };

  const total = results.data?.total ?? 0;
  const items = results.data?.items ?? [];
  const today = todayDateOnly(new Date(), me?.timeZone);
  const columns: TableColumn<Row>[] = [
    { id: 'key', header: t('searchPage.colKey'), width: '130px', render: (r) => <span className={styles.key}><WorkTypeTile icon={r.workType.icon as never} color={r.workType.color as never} label={r.workType.name} /><Link to={itemUrl(r.key)} className={r.status.isFinal ? styles.struck : undefined}>{r.key}</Link></span> },
    { id: 'summary', header: t('searchPage.colSummary'), render: (r) => <Link to={itemUrl(r.key)} className={styles.link}>{r.summary}</Link> },
    { id: 'space', header: t('searchPage.colSpace'), width: '140px', render: (r) => r.spaceName },
    { id: 'status', header: t('searchPage.colStatus'), width: '140px', render: (r) => <Lozenge category={LOZENGE[r.status.category]}>{r.status.name}</Lozenge> },
    { id: 'priority', header: t('searchPage.colPriority'), width: '64px', render: (r) => (r.priority ? <PriorityGlyph icon={r.priority.icon as never} label={r.priority.name} /> : '') },
    { id: 'assignee', header: t('searchPage.colAssignee'), width: '64px', render: (r) => <Avatar user={r.assignee ? { id: String(r.assignee.id), name: r.assignee.displayName, avatarUrl: r.assignee.avatarUrl, initials: r.assignee.initials } : null} size="small" /> },
    { id: 'due', header: t('searchPage.colDue'), width: '100px', render: (r) => (r.dueDate ? <span className={!r.status.isFinal && r.dueDate <= today ? styles.overdue : undefined}>{formatDate(r.dueDate)}</span> : '–') },
    { id: 'updated', header: t('searchPage.colUpdated'), width: '110px', render: (r) => formatRelativeTime(r.updatedAt) },
  ];
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{filter.data?.name ?? t('searchPage.title')}</h1>
        {filter.data && (
          <>
            <Button variant="icon" aria-pressed={filter.data.starred} label={t(filter.data.starred ? 'searchPage.unstar' : 'searchPage.star')} icon={<Star size={20} aria-hidden="true" fill={filter.data.starred ? 'currentColor' : 'none'} />} onClick={() => star.mutate()} />
            {filter.data.owner && <span className={styles.small}>{t('searchPage.owner', { name: filter.data.owner.displayName })}</span>}
            {changed && <span className={styles.small}>{t('searchPage.edited')}</span>}
          </>
        )}
        <span style={{ flex: 1 }} />
        {filter.data?.canEdit && changed && <Button onClick={() => void overwrite()}>{t('searchPage.save')}</Button>}
        {changed && <Button variant="subtle" onClick={() => setText(filter.data?.query ?? '')}>{t('searchPage.reset')}</Button>}
        <Button onClick={() => setSaving('new')}>{t('searchPage.saveAs')}</Button>
      </div>
      <div role="group" aria-label={t('searchPage.modeLabel')} className={styles.modes}>
        {(['basic', 'query'] as const).map((m) => (
          <Button key={m} selected={mode === m} aria-pressed={mode === m} onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('mode', m); return n; }, { replace: true })}>{t(m === 'basic' ? 'searchPage.basic' : 'searchPage.query')}</Button>
        ))}
      </div>
      <form className={styles.criteria} onSubmit={submit} noValidate>
        {mode === 'basic' ? (
          <>
            <TextField label={t('searchPage.text')} value={basic.text} onValueChange={(v) => setBasic({ ...basic, text: v })} />
            <TextField label={t('searchPage.type')} value={basic.type} onValueChange={(v) => setBasic({ ...basic, type: v })} />
            <TextField label={t('searchPage.status')} value={basic.status} onValueChange={(v) => setBasic({ ...basic, status: v })} />
            <Checkbox label={t('searchPage.mine')} checked={basic.mine} onCheckedChange={(v) => setBasic({ ...basic, mine: v === true })} />
          </>
        ) : (
          <div className={styles.editor}>
            <TextArea
              label={t('searchPage.queryLabel')} hideLabel rows={2} value={text} placeholder={t('searchPage.placeholder')} style={{ fontFamily: 'var(--font-family-code)' }}
              error={issue ? t('searchPage.invalid', { line: issue.line, column: issue.column, message: issue.message }) : undefined} helper={t('searchPage.help')}
              onValueChange={setText} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
            />
          </div>
        )}
        <Button type="submit" variant="primary" disabled={mode === 'query' && (Boolean(issue) || !text.trim())}>{t('searchPage.search')}</Button>
      </form>
      <div className={styles.toolbar}>
        <span aria-live="polite">{results.data ? t('searchPage.count', { count: total }) : ''}</span>
      </div>
      {badQuery && <MessageBanner type="error">{badQuery}</MessageBanner>}
      {results.isError && !badQuery && <MessageBanner type="error" action={<Button size="compact" onClick={() => void results.refetch()}>{t('common.retry')}</Button>}>{t('searchPage.error')}</MessageBanner>}
      <div className={results.isPlaceholderData ? styles.dim : undefined} aria-busy={results.isFetching || undefined}>
        <Table aria-label={t('searchPage.table')} columns={columns} rows={items} getRowId={(r) => r.key} getRowLabel={(r) => r.key} loading={results.isPending && run !== null}
          empty={<EmptyState variant="compact" icon={SearchX} title={t('searchPage.emptyTitle')} description={t('searchPage.emptyBody')} />} />
      </div>
      {total > 0 && (
        <div className={styles.footer}>
          <span>{t('searchPage.range', { from: page.offset + 1, to: Math.min(total, page.offset + page.limit), total })}</span>
          <Button disabled={page.offset === 0} onClick={() => setPage({ ...page, offset: Math.max(0, page.offset - page.limit) })}>{t('searchPage.previous')}</Button>
          <Button disabled={page.offset + page.limit >= total} onClick={() => setPage({ ...page, offset: page.offset + page.limit })}>{t('searchPage.next')}</Button>
          <Select hideLabel label={t('searchPage.perPage')} options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))} value={{ value: String(page.limit), label: String(page.limit) }} onChange={(o) => o && setPage({ limit: Number(o.value), offset: 0 })} />
        </div>
      )}
      {saving && <SaveFilterDialog query={mode === 'basic' ? buildQuery(basic) : text.trim()} onClose={() => setSaving(null)} onSaved={(f) => { void queryClient.invalidateQueries({ queryKey: ['filters'] }); toast.show({ type: 'success', message: t('searchPage.saved', { name: f.name }) }); setParams(new URLSearchParams({ filter: String(f.id) }), { replace: true }); }} />}
    </div>
  );
}

/** Save as (SE-04): name and sharing. */
export function SaveFilterDialog({ query, initialName = '', onClose, onSaved }: { query: string; initialName?: string; onClose: () => void; onSaved: (f: ApiSchemas['SavedFilterDto']) => void }) {
  const [name, setName] = useState(initialName);
  const [level, setLevel] = useState<ApiSchemas['FilterSharing']>('private');
  const [spaceKey, setSpaceKey] = useState<{ value: string; label: string } | null>(null);
  const [group, setGroup] = useState<{ value: string; label: string } | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const spaces = useQuery({ queryKey: ['spaces', 'sharing'], enabled: level === 'space', queryFn: () => unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: 100 } } })), retry: false });
  const groups = useQuery({ queryKey: ['groups', 'sharing'], enabled: level === 'group', queryFn: () => unwrap(api.GET('/api/v1/groups', { params: { query: { limit: 100 } } })), retry: false });
  const submit = async () => {
    if (!name.trim()) { setError(t('searchPage.nameRequired')); return; }
    if ((level === 'space' && !spaceKey) || (level === 'group' && !group)) { setError(t('searchPage.chooseTarget')); return; }
    setBusy(true);
    try {
      const saved = await unwrap(api.POST('/api/v1/filters', { body: { name: name.trim(), query, sharing: { level, ...(level === 'space' ? { spaceKey: spaceKey?.value } : {}), ...(level === 'group' ? { groupId: Number(group?.value) } : {}) } } }));
      onSaved(saved);
      onClose();
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError && e.code === 'NAME_TAKEN' ? t('searchPage.nameTaken') : t('searchPage.saveFailed'));
    }
  };
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('searchPage.saveTitle')} submitting={busy} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={busy} onClick={() => void submit()}>{t('searchPage.save')}</Button></>}>
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('searchPage.filterName')} required value={name} error={error} maxLength={100} autoFocus onValueChange={(v) => { setName(v); setError(undefined); }} />
        <div>
          <div className={styles.groupLabel} id="share-label">{t('searchPage.sharing')}</div>
          <RadioGroup aria-labelledby="share-label" value={level} onValueChange={(v) => setLevel(v as typeof level)} options={[{ value: 'private', label: t('searchPage.private') }, { value: 'space', label: t('searchPage.space') }, { value: 'group', label: t('searchPage.group') }, { value: 'everyone', label: t('searchPage.everyone') }]} />
        </div>
        {level === 'space' && <Select label={t('searchPage.chooseSpace')} options={(spaces.data?.items ?? []).map((s) => ({ value: s.key, label: s.name }))} value={spaceKey} onChange={setSpaceKey} />}
        {level === 'group' && <Select label={t('searchPage.chooseGroup')} options={(groups.data?.items ?? []).map((g) => ({ value: String(g.id), label: g.name }))} value={group} onChange={setGroup} />}
      </form>
    </Modal>
  );
}
