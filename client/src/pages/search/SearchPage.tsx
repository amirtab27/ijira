import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, SearchX, Star, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import { Avatar, Button, DatePicker, DropdownMenu, EmptyState, InlineEdit, Lozenge, MessageBanner, Modal, MultiSelect, RadioGroup, Select, Table, TextArea, TextField, useToast, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { formatDate, formatDuration, formatRelativeTime, todayDateOnly } from '../../lib/format';
import { useDebounced } from '../../lib/useDebounced';
import { useIsTablet } from '../../shell/sidebarPrefs';
import { WorkItemView } from '../workItem/WorkItemView';
import { PriorityGlyph, WorkTypeTile } from '../spaces/shared';
import { itemUrl } from '../workItem/data';
import { BulkWizard } from './BulkWizard';
import { AssigneeCell, CELL_EDITABLE, CustomCell, DueCell, EstimateCell, LabelsCell, PriorityCell, RefCell, StatusCell } from './CellEdit';
import { ValueDisplay } from '../customFields/values';
import { ColumnsPopover } from './ColumnsPopover';
import { buildQuery, EMPTY_BASIC, parseBasic, type BasicCriteria, type DateRange } from './basic';
import { QueryEditor } from './QueryEditor';
import styles from './search.module.css';

type Row = ApiSchemas['SearchRowDto'];
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
const PAGE_SIZES = [25, 50, 100];
const quote = (v: string) => `"${v.replace(/"/g, '\\"')}"`;

function DateCriterion({ label, value, onChange }: { label: string; value: DateRange; onChange: (v: DateRange) => void }) {
  const options = [{ value: 'any', label: t('searchPage.anyTime') }, { value: '7', label: t('searchPage.last7') }, { value: '30', label: t('searchPage.last30') }, { value: 'custom', label: t('searchPage.customRange') }];
  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end' }}>
      <Select label={label} options={options} value={options.find((o) => o.value === value.mode) ?? null} onChange={(o) => o && onChange({ ...value, mode: o.value as DateRange['mode'] })} />
      {value.mode === 'custom' && <><DatePicker label={t('searchPage.from')} value={value.from} onChange={(v) => onChange({ ...value, from: v })} /><DatePicker label={t('searchPage.to')} value={value.to} onChange={(v) => onChange({ ...value, to: v })} /></>}
    </div>
  );
}

/** A multi-select whose options come from the query language's values for one field. */
function ValuesSelect({ label, field, value, onChange, extra = [] }: { label: string; field: string; value: string[]; onChange: (v: string[]) => void; extra?: string[] }) {
  const load = useCallback(async (q: string) => {
    const r = await unwrap(api.GET('/api/v1/iql/values', { params: { query: { field, prefix: q } } }));
    return [...extra.filter((x) => x.toLowerCase().startsWith(q.toLowerCase())), ...r.items.map((i) => i.value)].map((v) => ({ value: v, label: v }));
  }, [field, extra]);
  return <MultiSelect label={label} loadOptions={load} value={value.map((v) => ({ value: v, label: v }))} onChange={(o) => onChange(o.map((x) => x.value))} />;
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
  const [basic, setBasic] = useState<BasicCriteria>({ ...EMPTY_BASIC, text: params.get('text') ?? '' });
  const [run, setRun] = useState<{ query?: string; filterId?: number } | null>(urlQuery ? { query: urlQuery } : params.get('text') ? { query: buildQuery({ ...EMPTY_BASIC, text: params.get('text') ?? '' }) } : filterId ? { filterId } : { query: buildQuery({ ...EMPTY_BASIC, mine: true }) });
  const [page, setPage] = useState({ limit: 50, offset: 0 });
  const [saving, setSaving] = useState<'new' | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectAll, setSelectAll] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [exporting, setExporting] = useState<'current' | 'all' | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [stale, setStale] = useState<Set<string>>(new Set());
  const [detailKey, setDetailKey] = useState<string | null>(null);
  const tablet = useIsTablet();
  const [layout, setLayout] = useState<'list' | 'detail'>(() => (localStorage.getItem('ijira.search.layout') === 'detail' ? 'detail' : 'list'));
  const effectiveLayout = tablet ? 'detail' : layout;
  const setLayoutPersist = (l: 'list' | 'detail') => { setLayout(l); localStorage.setItem('ijira.search.layout', l); };

  const debounced = useDebounced(text.trim(), 400);
  const validation = useQuery({ queryKey: ['iql', 'validate', debounced], enabled: mode === 'query' && Boolean(debounced), queryFn: () => unwrap(api.POST('/api/v1/iql/validate', { body: { query: debounced } })), retry: false });
  const issue = validation.data && !validation.data.valid ? validation.data.errors[0] : undefined;

  const DEFAULT_COLUMNS = ['key', 'summary', 'space', 'status', 'priority', 'assignee', 'due', 'updated'];
  const [chosen, setChosen] = useState<string[]>(() => {
    try { const saved = JSON.parse(localStorage.getItem('ijira.search.columns') ?? 'null') as string[] | null; return saved?.length ? saved : DEFAULT_COLUMNS; } catch { return DEFAULT_COLUMNS; }
  });
  // Custom fields are columns too (BE-10), from the lookup open to any signed-in person.
  const customDefs = useQuery({ queryKey: ['custom-fields', 'lookup'], staleTime: 5 * 60_000, retry: false, queryFn: () => unwrap(api.GET('/api/v1/custom-fields/lookup')) });
  const customCols = customDefs.data?.items ?? [];
  const customIds = chosen.filter((c) => c.startsWith('cf:')).map((c) => Number(c.slice(3))).filter((id) => customCols.some((f) => f.id === id)).slice(0, 20);
  const results = useQuery({
    queryKey: ['search', 'results', run, page, customIds], enabled: run !== null, retry: false, placeholderData: (p) => p,
    queryFn: () => unwrap(api.POST('/api/v1/work-items/search', { body: { ...(run?.filterId ? { filterId: run.filterId } : { query: run?.query ?? '' }), limit: page.limit, offset: page.offset, ...(customIds.length ? { customFieldIds: customIds } : {}) } })),
  });
  const badQuery = results.error instanceof ApiError && results.error.code === 'INVALID_FILTER' ? results.error.fieldErrors[0]?.message ?? results.error.message : undefined;

  const [cantBasic, setCantBasic] = useState(false);
  const [extras, setExtras] = useState<Array<'reporters' | 'priorities' | 'labels' | 'fixVersions' | 'components' | 'resolutions' | 'created' | 'updated' | 'due'>>([]);
  const switchMode = (m: 'basic' | 'query') => {
    if (m === mode) return;
    if (m === 'query') { setText(buildQuery(basic)); setCantBasic(false); } else {
      const parsed = parseBasic(text);
      if (!parsed) { setCantBasic(true); return; }
      setBasic(parsed);
      setExtras(([['reporters', parsed.reporters], ['priorities', parsed.priorities], ['labels', parsed.labels], ['fixVersions', parsed.fixVersions], ['components', parsed.components], ['resolutions', parsed.resolutions]] as const).filter(([, v]) => v.length).map(([k]) => k as (typeof extras)[number]).concat((['created', 'updated', 'due'] as const).filter((k) => parsed[k].mode !== 'any')));
      setCantBasic(false);
    }
    setParams((p) => { const n = new URLSearchParams(p); n.set('mode', m); return n; }, { replace: true });
  };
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

  useEffect(() => { setSelected(new Set()); setSelectAll(false); }, [run, page]);
  const EXPORT_CAP = 10_000;
  const startExport = (mode: 'current' | 'all') => {
    if ((results.data?.total ?? 0) > EXPORT_CAP) setExporting(mode); else void runExport(mode);
  };
  const runExport = async (mode: 'current' | 'all') => {
    setExportBusy(true);
    try {
      const body: ApiSchemas['ExportRequestDto'] = {
        mode, ...(run?.filterId ? { filterId: run.filterId } : { query: run?.query ?? '' }), name: filter.data?.name ?? 'search',
        ...(mode === 'current' ? { columns: chosen.filter((c) => c.startsWith('cf:') || ['type', 'key', 'summary', 'space', 'assignee', 'reporter', 'priority', 'status', 'resolution', 'created', 'updated', 'resolved', 'due', 'labels', 'sprint', 'parent'].includes(c)) as NonNullable<ApiSchemas['ExportRequestDto']['columns']> } : {}),
      };
      const res = await fetch('/api/v1/work-items/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') ?? '';
      const named = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? `${body.name}-${todayDateOnly(new Date())}.csv`;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = named;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
      toast.show({ type: 'success', message: t('bulk.exportDone', { rows: res.headers.get('X-Export-Rows') ?? '' }) });
      setExporting(null);
    } catch {
      toast.show({ type: 'error', message: t('bulk.exportFailed') });
    } finally {
      setExportBusy(false);
    }
  };
  const total = results.data?.total ?? 0;
  const items = results.data?.items ?? [];
  // After an inline edit the row is re-checked against the query; one that no longer matches stays, greyed (search.md 1.3).
  const refreshRow = async (row: Row) => {
    await queryClient.invalidateQueries({ queryKey: ['item', row.key.toUpperCase()] });
    const base = run?.filterId ? filter.data?.query : run?.query;
    if (base) {
      const q = base.replace(/\s+ORDER\s+BY\s+.*$/i, '').trim();
      const again = await unwrap(api.POST('/api/v1/work-items/search', { body: { query: `${q ? `(${q}) AND ` : ''}key = ${row.key}`, limit: 1, offset: 0 } }));
      setStale((s2) => { const n = new Set(s2); if (again.total === 0) n.add(row.key); else n.delete(row.key); return n; });
    }
    const one = await unwrap(api.POST('/api/v1/work-items/search', { body: { query: `key = ${row.key}`, limit: 1, offset: 0, ...(customIds.length ? { customFieldIds: customIds } : {}) } }));
    const updated = one.items[0];
    if (updated) queryClient.setQueriesData<typeof results.data>({ queryKey: ['search', 'results'] }, (old) => (old ? { ...old, items: old.items.map((r) => (r.key === row.key ? updated : r)) } : old));
  };
  const saveCell = (row: Row) => async (patch: ApiSchemas['UpdateWorkItemDto']) => {
    try {
      await unwrap(api.PATCH('/api/v1/work-items/{key}', { params: { path: { key: row.key } }, body: patch }));
      await refreshRow(row);
    } catch { toast.show({ type: 'error', message: t('bulk.inlineSaveFailed') }); }
  };
  const transitionCell = (row: Row) => async (transitionId: number) => {
    try {
      await unwrap(api.POST('/api/v1/work-items/{key}/transitions', { params: { path: { key: row.key } }, body: { transitionId } }));
      await refreshRow(row);
    } catch { toast.show({ type: 'error', message: t('bulk.inlineSaveFailed') }); }
  };
  const today = todayDateOnly(new Date(), me?.timeZone);
  const allColumns: Array<TableColumn<Row>> = [
    { id: 'key', header: t('searchPage.colKey'), width: '130px', render: (r) => <span className={`${styles.key} ${stale.has(r.key) ? styles.stale : ''}`} title={stale.has(r.key) ? t('searchPage.noLongerMatches') : undefined}><WorkTypeTile icon={r.workType.icon as never} color={r.workType.color as never} label={r.workType.name} /><Link to={itemUrl(r.key)} className={r.status.isFinal ? styles.struck : undefined}>{r.key}</Link></span> },
    {
      id: 'summary', header: t('searchPage.colSummary'),
      render: (r) => (r.canEdit
        ? <InlineEdit label={t('bulk.editSummary')} value={r.summary} validate={(v) => (!v.trim() ? t('item.summaryRequired') : v.length > 255 ? t('item.summaryLength') : undefined)}
            onSave={async (v) => { await unwrap(api.PATCH('/api/v1/work-items/{key}', { params: { path: { key: r.key } }, body: { summary: v.trim() } })); void queryClient.invalidateQueries({ queryKey: ['search', 'results'] }); }} />
        : <Link to={itemUrl(r.key)} className={styles.link}>{r.summary}</Link>),
    },
    { id: 'space', header: t('searchPage.colSpace'), width: '140px', render: (r) => r.spaceName },
    { id: 'status', header: t('searchPage.colStatus'), width: '140px', render: (r) => (r.canTransition ? <StatusCell row={r} onTransition={transitionCell(r)} /> : <Lozenge category={LOZENGE[r.status.category]}>{r.status.name}</Lozenge>) },
    { id: 'priority', header: t('searchPage.colPriority'), width: '120px', render: (r) => (r.canEdit ? <PriorityCell row={r} onSave={saveCell(r)} /> : r.priority ? <PriorityGlyph icon={r.priority.icon as never} label={r.priority.name} /> : '') },
    { id: 'assignee', header: t('searchPage.colAssignee'), width: '150px', render: (r) => (r.canAssign ? <AssigneeCell row={r} onSave={saveCell(r)} /> : <Avatar user={r.assignee ? { id: String(r.assignee.id), name: r.assignee.displayName, avatarUrl: r.assignee.avatarUrl, initials: r.assignee.initials } : null} size="small" />) },
    { id: 'due', header: t('searchPage.colDue'), width: '130px', render: (r) => { const text = r.dueDate ? <span className={!r.status.isFinal && r.dueDate <= today ? styles.overdue : undefined}>{formatDate(r.dueDate)}</span> : '–'; return r.canEdit ? <DueCell row={r} text={text} onSave={saveCell(r)} /> : text; } },
    { id: 'updated', header: t('searchPage.colUpdated'), width: '110px', render: (r) => formatRelativeTime(r.updatedAt) },
    { id: 'reporter', header: t('bulk.colReporter'), width: '120px', render: (r) => r.reporter?.displayName ?? '' },
    { id: 'resolution', header: t('bulk.colResolution'), width: '110px', render: (r) => r.resolution ?? '' },
    { id: 'created', header: t('bulk.colCreated'), width: '110px', render: (r) => formatDate(r.createdAt) },
    { id: 'resolved', header: t('bulk.colResolved'), width: '110px', render: (r) => (r.resolvedAt ? formatDate(r.resolvedAt) : '') },
    { id: 'labels', header: t('bulk.colLabels'), width: '140px', render: (r) => (r.canEdit ? <LabelsCell row={r} onSave={saveCell(r)} /> : r.labels.join(', ')) },
    { id: 'components', header: t('searchPage.component'), width: '140px', render: (r) => (r.canEdit ? <RefCell kind="components" row={r} onSave={saveCell(r)} /> : r.components.join(', ')) },
    { id: 'fixVersions', header: t('searchPage.fixVersion'), width: '140px', render: (r) => (r.canEdit ? <RefCell kind="fixVersions" row={r} onSave={saveCell(r)} /> : r.fixVersions.join(', ')) },
    { id: 'originalEstimate', header: t('item.originalEstimate'), width: '120px', render: (r) => (r.canEdit ? <EstimateCell row={r} onSave={saveCell(r)} /> : r.originalEstimateMinutes === null ? '' : formatDuration(r.originalEstimateMinutes)) },
    { id: 'sprint', header: t('bulk.colSprint'), width: '120px', render: (r) => r.sprint ?? '' },
    { id: 'parent', header: t('bulk.colParent'), width: '100px', render: (r) => r.parentKey ?? '' },
    ...customCols.map((f): TableColumn<Row> => ({ id: `cf:${f.id}`, header: f.name, width: '140px', render: (r) => (r.canEdit && CELL_EDITABLE.includes(f.type) ? <CustomCell row={r} field={f} onSave={saveCell(r)} /> : <ValueDisplay type={f.type} value={r.custom?.[String(f.id)]?.value} display={r.custom?.[String(f.id)]?.display ?? null} />) })),
  ];
  const columns = chosen.map((id) => allColumns.find((c) => c.id === id)).filter((c): c is TableColumn<Row> => Boolean(c));
  const updateColumns = (ids: string[]) => { setChosen(ids); localStorage.setItem('ijira.search.columns', JSON.stringify(ids)); };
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
          <Button key={m} selected={mode === m} aria-pressed={mode === m} onClick={() => switchMode(m)}>{t(m === 'basic' ? 'searchPage.basic' : 'searchPage.query')}</Button>
        ))}
      </div>
      {cantBasic && <MessageBanner type="warning">{t('searchPage.cantBasic')}</MessageBanner>}
      <form className={styles.criteria} onSubmit={submit} noValidate>
        {mode === 'basic' ? (
          <>
            <TextField label={t('searchPage.text')} value={basic.text} onValueChange={(v) => setBasic({ ...basic, text: v })} />
            <ValuesSelect label={t('searchPage.basicSpace')} field="space" value={basic.spaces} onChange={(v) => setBasic({ ...basic, spaces: v })} />
            <ValuesSelect label={t('searchPage.type')} field="type" value={basic.types} onChange={(v) => setBasic({ ...basic, types: v })} />
            <ValuesSelect label={t('searchPage.status')} field="status" value={basic.statuses} onChange={(v) => setBasic({ ...basic, statuses: v })} />
            <ValuesSelect label={t('searchPage.assignee')} field="assignee" value={basic.assignees} onChange={(v) => setBasic({ ...basic, assignees: v })} extra={['Current user', 'Unassigned']} />
            {extras.map((k) => {
              const labels: Record<string, string> = { reporters: t('searchPage.reporter'), priorities: t('searchPage.priority'), labels: t('searchPage.label'), fixVersions: t('searchPage.fixVersion'), components: t('searchPage.component'), resolutions: t('searchPage.resolution'), created: t('searchPage.created'), updated: t('searchPage.updated'), due: t('searchPage.dueDate') };
              const fields: Record<string, string> = { reporters: 'reporter', priorities: 'priority', labels: 'labels', fixVersions: 'fixVersion', components: 'component', resolutions: 'resolution' };
              const isDate = k === 'created' || k === 'updated' || k === 'due';
              return (
                <div key={k} style={{ display: 'flex', gap: 4, alignItems: 'flex-end' }}>
                  {isDate ? <DateCriterion label={labels[k]} value={basic[k]} onChange={(v) => setBasic({ ...basic, [k]: v })} /> : <ValuesSelect label={labels[k]} field={fields[k]} value={basic[k] as string[]} onChange={(v) => setBasic({ ...basic, [k]: v })} />}
                  <Button variant="icon" size="compact" label={t('searchPage.removeCriterion', { name: labels[k] })} icon={<X size={16} aria-hidden="true" />} onClick={() => { setExtras(extras.filter((x) => x !== k)); setBasic({ ...basic, [k]: isDate ? { mode: 'any', from: null, to: null } : [] }); }} />
                </div>
              );
            })}
            <DropdownMenu
              items={(['reporters', 'priorities', 'labels', 'fixVersions', 'components', 'resolutions', 'created', 'updated', 'due'] as const).filter((k) => !extras.includes(k)).map((k) => ({
                id: k, label: ({ reporters: t('searchPage.reporter'), priorities: t('searchPage.priority'), labels: t('searchPage.label'), fixVersions: t('searchPage.fixVersion'), components: t('searchPage.component'), resolutions: t('searchPage.resolution'), created: t('searchPage.created'), updated: t('searchPage.updated'), due: t('searchPage.dueDate') })[k], onSelect: () => setExtras([...extras, k]),
              }))}
              trigger={<Button icon={<Plus size={16} aria-hidden="true" />}>{t('searchPage.more')}</Button>}
            />
          </>
        ) : (
          <div className={styles.editor}>
            <QueryEditor value={text} onChange={setText} onRun={() => submit()} error={issue ? t('searchPage.invalid', { line: issue.line, column: issue.column, message: issue.message }) : undefined} />
          </div>
        )}
        <Button type="submit" variant="primary" disabled={mode === 'query' && (Boolean(issue) || !text.trim())}>{t('searchPage.search')}</Button>
      </form>
      <div className={styles.toolbar}>
        <span aria-live="polite">{results.data ? t('searchPage.count', { count: total }) : ''}</span>
        <ColumnsPopover all={allColumns.map((c) => ({ id: c.id, label: c.header }))} selected={chosen} defaults={DEFAULT_COLUMNS} onChange={updateColumns} />
        {!tablet && (
          <div role="group" aria-label={t('searchPage.layout')} style={{ display: 'flex', gap: 4 }}>
            <Button size="compact" selected={layout === 'list'} aria-pressed={layout === 'list'} onClick={() => setLayoutPersist('list')}>{t('searchPage.listView')}</Button>
            <Button size="compact" selected={layout === 'detail'} aria-pressed={layout === 'detail'} onClick={() => setLayoutPersist('detail')}>{t('searchPage.detailView')}</Button>
          </div>
        )}
        <DropdownMenu align="end" items={[{ id: 'cur', label: t('bulk.exportCurrent'), onSelect: () => startExport('current') }, { id: 'all', label: t('bulk.exportAll'), onSelect: () => startExport('all') }]}
          trigger={<Button disabled={total === 0}>{t('bulk.export')}</Button>} />
      </div>
      {badQuery && <MessageBanner type="error">{badQuery}</MessageBanner>}
      {results.isError && !badQuery && <MessageBanner type="error" action={<Button size="compact" onClick={() => void results.refetch()}>{t('common.retry')}</Button>}>{t('searchPage.error')}</MessageBanner>}
      {selected.size > 0 && (
        <div className={styles.selectionBar} role="region" aria-label={t('bulk.selected', { count: selectAll ? total : selected.size })}>
          <span aria-live="polite">{t('bulk.selected', { count: selectAll ? total : selected.size })}</span>
          {!selectAll && selected.size === items.length && total > items.length && total <= 1000 && <Button variant="subtle" size="compact" onClick={() => setSelectAll(true)}>{t('bulk.selectAll', { count: total })}</Button>}
          {selectAll && <span className={styles.small}>{t('bulk.allSelected', { count: total })}</span>}
          {(selectAll ? total : selected.size) > 1000 ? <span className={styles.small}>{t('bulk.tooMany')}</span> : null}
          <Button disabled={(selectAll ? total : selected.size) > 1000} onClick={() => setBulk(true)}>{t('bulk.bulkChange')}</Button>
          <Button variant="subtle" onClick={() => { setSelected(new Set()); setSelectAll(false); }}>{t('bulk.clear')}</Button>
        </div>
      )}
      {effectiveLayout === 'detail' ? (
        <div className={styles.detail}>
          <div className={styles.detailList} role="listbox" aria-label={t('searchPage.detailList')}
            onKeyDown={(e) => {
              const i = items.findIndex((r) => r.key === (detailKey ?? items[0]?.key));
              if (e.key === 'ArrowDown' || e.key === 'j') { e.preventDefault(); setDetailKey(items[Math.min(items.length - 1, i + 1)]?.key ?? null); }
              if (e.key === 'ArrowUp' || e.key === 'k') { e.preventDefault(); setDetailKey(items[Math.max(0, i - 1)]?.key ?? null); }
            }}>
            {items.map((r) => (
              <button key={r.key} type="button" role="option" aria-selected={r.key === (detailKey ?? items[0]?.key)} aria-current={r.key === (detailKey ?? items[0]?.key)} className={styles.detailRow} onClick={() => setDetailKey(r.key)}>
                <WorkTypeTile icon={r.workType.icon as never} color={r.workType.color as never} label={r.workType.name} />
                <span className={r.status.isFinal ? styles.struck : undefined}>{r.key}</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.summary}</span>
                <Lozenge category={LOZENGE[r.status.category]}>{r.status.name}</Lozenge>
              </button>
            ))}
            {items.length === 0 && !results.isPending && <EmptyState variant="compact" icon={SearchX} title={t('searchPage.emptyTitle')} description={t('searchPage.emptyBody')} />}
          </div>
          <div className={styles.detailPane}>
            {(detailKey ?? items[0]?.key) ? <WorkItemView key={detailKey ?? items[0]?.key} itemKey={(detailKey ?? items[0]?.key) as string} form="panel" /> : <p className={styles.small} style={{ padding: 16 }}>{t('searchPage.selectToView')}</p>}
          </div>
        </div>
      ) : (
      <div className={results.isPlaceholderData ? styles.dim : undefined} aria-busy={results.isFetching || undefined}
        onKeyDown={(e) => { if (e.key === 'Escape' && selected.size > 0) { setSelected(new Set()); setSelectAll(false); } }}>
        <Table aria-label={t('searchPage.table')} columns={columns} rows={items} selectedIds={selected} onSelectionChange={(ids) => { setSelected(ids); if (ids.size !== items.length) setSelectAll(false); }} getRowId={(r) => r.key} getRowLabel={(r) => r.key} loading={results.isPending && run !== null}
          empty={<EmptyState variant="compact" icon={SearchX} title={t('searchPage.emptyTitle')} description={t('searchPage.emptyBody')} />} />
      </div>
      )}
      {total > 0 && (
        <div className={styles.footer}>
          <span>{t('searchPage.range', { from: page.offset + 1, to: Math.min(total, page.offset + page.limit), total })}</span>
          <Button disabled={page.offset === 0} onClick={() => setPage({ ...page, offset: Math.max(0, page.offset - page.limit) })}>{t('searchPage.previous')}</Button>
          <Button disabled={page.offset + page.limit >= total} onClick={() => setPage({ ...page, offset: page.offset + page.limit })}>{t('searchPage.next')}</Button>
          <Select hideLabel label={t('searchPage.perPage')} options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))} value={{ value: String(page.limit), label: String(page.limit) }} onChange={(o) => o && setPage({ limit: Number(o.value), offset: 0 })} />
        </div>
      )}
      {bulk && items.length > 0 && (
        <BulkWizard
          count={selectAll ? total : selected.size}
          selection={selectAll ? (run?.filterId ? { filterId: run.filterId } : { query: run?.query ?? '' }) : { keys: [...selected] }}
          sampleKey={[...selected][0] ?? items[0].key} sampleSpaceKey={items.find((r) => selected.has(r.key))?.spaceKey ?? items[0].spaceKey}
          spaceKeys={[...new Set(items.filter((r) => selectAll || selected.has(r.key)).map((r) => r.spaceKey))]}
          onClose={() => setBulk(false)} onFinished={() => { setSelected(new Set()); setSelectAll(false); void queryClient.invalidateQueries({ queryKey: ['search', 'results'] }); }}
        />
      )}
      {exporting && (
        <Modal open onOpenChange={(o) => { if (!o) setExporting(null); }} size="small" title={t('bulk.exportTitle')}
          footer={<><Button variant="subtle" disabled={exportBusy} onClick={() => setExporting(null)}>{t('common.cancel')}</Button><Button variant="primary" loading={exportBusy} onClick={() => void runExport(exporting)}>{t('bulk.exportConfirm')}</Button></>}>
          <MessageBanner type="warning">{t('bulk.exportTruncated')}</MessageBanner>
        </Modal>
      )}
      {saving && <SaveFilterDialog query={mode === 'basic' ? buildQuery(basic) : text.trim()} onClose={() => setSaving(null)} onSaved={(f) => { void queryClient.invalidateQueries({ queryKey: ['filters'] }); toast.show({ type: 'success', message: t('searchPage.saved', { name: f.name }) }); setParams(new URLSearchParams({ filter: String(f.id) }), { replace: true }); }} />}
    </div>
  );
}

/** Save as (SE-04): name and sharing. */
export function SaveFilterDialog({ query, initialName = '', existing, onClose, onSaved }: { query: string; initialName?: string; existing?: ApiSchemas['SavedFilterDto']; onClose: () => void; onSaved: (f: ApiSchemas['SavedFilterDto']) => void }) {
  const [name, setName] = useState(existing?.name ?? initialName);
  const [level, setLevel] = useState<ApiSchemas['FilterSharing']>(existing?.sharing.level ?? 'private');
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
      const sharing = { level, ...(level === 'space' ? { spaceKey: spaceKey?.value } : {}), ...(level === 'group' ? { groupId: Number(group?.value) } : {}) };
      const saved = existing
        ? await unwrap(api.PATCH('/api/v1/filters/{id}', { params: { path: { id: existing.id } }, body: { name: name.trim(), sharing } }))
        : await unwrap(api.POST('/api/v1/filters', { body: { name: name.trim(), query, sharing } }));
      onSaved(saved);
      onClose();
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError && e.code === 'NAME_TAKEN' ? t('searchPage.nameTaken') : t('searchPage.saveFailed'));
    }
  };
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(existing ? 'filters.editTitle' : 'searchPage.saveTitle')} submitting={busy} onSubmit={() => void submit()}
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
