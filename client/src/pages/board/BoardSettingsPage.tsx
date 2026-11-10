import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Filter, X } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { Navigate, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { usePageTitle } from '../../app/session';
import {
  Breadcrumbs, Button, Checkbox, DatePicker, EmptyState, MessageBanner, Modal, MultiSelect, RadioGroup, Select, Skeleton, TextArea, TextField, Toggle, useToast,
} from '../../components';
import { t, type StringKey } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { lookupUsers } from '../spaces/shared';
import { boardUrl, useBoard, type Board } from './data';
import { ConfigureColumns } from './ConfigureColumns';
import { ScopeFields, type Scope } from './BoardAdmin';
import { PALETTE } from './CardView';
import spaceStyles from '../spaces/spaces.module.css';
import styles from './board.module.css';

type Settings = ApiSchemas['BoardSettingsDto'];

/** Custom field definitions for the card layout and the estimate choice. Site admins can list them; for anyone else the list is empty. */
function useCustomFieldDefs() {
  const q = useQuery({ queryKey: ['custom-fields', 'board-settings'], retry: false, staleTime: 5 * 60_000, queryFn: () => unwrap(api.GET('/api/v1/custom-fields', { params: { query: { limit: 200 } } })) });
  return q.data?.items ?? [];
}
type Section = 'general' | 'columns' | 'swimlanes' | 'quick-filters' | 'card-colours' | 'card-layout' | 'estimation' | 'working-days';
const SECTIONS: Array<{ id: Section; label: StringKey; scrumOnly?: boolean }> = [
  { id: 'general', label: 'boardSettings.general' }, { id: 'columns', label: 'boardSettings.columns' }, { id: 'swimlanes', label: 'boardSettings.swimlanes', scrumOnly: true },
  { id: 'quick-filters', label: 'boardSettings.quickFilters' }, { id: 'card-colours', label: 'boardSettings.cardColours' }, { id: 'card-layout', label: 'boardSettings.cardLayout' },
  { id: 'estimation', label: 'boardSettings.estimation', scrumOnly: true }, { id: 'working-days', label: 'boardSettings.workingDays', scrumOnly: true },
];
const COLOURS = ['grey', 'blue', 'green', 'purple', 'red', 'teal', 'orange'] as const;

/** Positions a server message under the row it names: "queries.1.query" -> row 1. */
function rowErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (e instanceof ApiError) for (const f of e.fieldErrors) out[f.field] = f.message;
  return out;
}

/** Save button with "Saved" text for 3 s and an error banner (active-sprints.md section 7). */
function useSave(run: () => Promise<void>) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const go = async () => {
    setSaving(true);
    setError(null);
    try { await run(); setSaved(true); setTimeout(() => setSaved(false), 3000); } catch (e) { setError(e ?? new Error('failed')); } finally { setSaving(false); }
  };
  return { saving, saved, error, go };
}
function SaveBar({ s, dirty, disabled }: { s: ReturnType<typeof useSave>; dirty: boolean; disabled?: boolean }) {
  return (
    <div className={spaceStyles.footerRow} style={{ alignItems: 'center' }}>
      <Button variant="primary" loading={s.saving} disabled={!dirty || disabled} onClick={() => void s.go()}>{t('boardSettings.save')}</Button>
      {s.saved && <span role="status" className={styles.meta}>{t('boardSettings.saved')}</span>}
    </div>
  );
}
const ErrorBanner = ({ s }: { s: ReturnType<typeof useSave> }) => (s.error && !(s.error instanceof ApiError && s.error.code === 'INVALID_FILTER') ? <MessageBanner type="error">{t('boardSettings.saveFailed')}</MessageBanner> : null);

/** /spaces/KEY/boards/ID/settings/{section} (active-sprints.md section 7). */
export function BoardSettingsPage() {
  const { key = '', id: rawId, section } = useParams();
  const id = Number(rawId);
  const board = useBoard(id);
  const settings = useQuery({ queryKey: ['board', id, 'settings'], queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/settings', { params: { path: { id } } })), retry: false, enabled: board.isSuccess && board.data.canConfigure });
  const b = board.data;
  const current = SECTIONS.find((s) => s.id === section);
  usePageTitle(b && current ? t('boardSettings.titleTab', { section: t(current.label), board: b.name }) : t('boardSettings.heading'));
  const navigate = useNavigate();

  if (!section) return <Navigate to={`${boardUrl(key, id)}/settings/general`} replace />;
  if (board.isPending) return <div className={spaceStyles.settingsPage}><Skeleton width="240px" height="var(--space-300)" /><Skeleton /></div>;
  if (board.error) return <PageState kind={pageStateFor(board.error)} onRetry={() => void board.refetch()} />;
  if (!b || b.spaceKey.toLowerCase() !== key.toLowerCase() || !current || (current.scrumOnly && b.type !== 'scrum')) return <PageState kind="notFound" />;
  if (!b.canConfigure) return <PageState kind="denied" />;
  const sections = SECTIONS.filter((s) => !s.scrumOnly || b.type === 'scrum');
  const base = `${boardUrl(b.spaceKey, b.id)}/settings`;
  const options = sections.map((s) => ({ value: s.id, label: t(s.label) }));
  return (
    <div className={spaceStyles.settingsLayout}>
      <nav className={spaceStyles.settingsNav} aria-label={t('boardSettings.nav')}>
        <NavLink to={boardUrl(b.spaceKey, b.id)} end className={spaceStyles.navLink}>{t('boardSettings.back')}</NavLink>
        <div className={spaceStyles.navHeading}>{t('boardSettings.heading')}</div>
        {sections.map((s) => <NavLink key={s.id} to={`${base}/${s.id}`} className={spaceStyles.navLink}>{t(s.label)}</NavLink>)}
      </nav>
      <div className={spaceStyles.settingsPage}>
        <div className={spaceStyles.navSelect}>
          <Select hideLabel label={t('spaceSettings.pageSelect')} options={options} value={options.find((o) => o.value === current.id) ?? null} onChange={(o) => o && navigate(`${base}/${o.value}`)} />
        </div>
        <Breadcrumbs items={[{ label: t('spaceSettings.crumbSpaces'), to: '/spaces' }, { label: b.spaceKey, to: `/spaces/${b.spaceKey}` }, { label: b.name, to: boardUrl(b.spaceKey, b.id) }, { label: t('boardSettings.crumbSettings') }]} />
        <h1 tabIndex={-1} className={spaceStyles.title}>{t(current.label)}</h1>
        {settings.isPending ? <Skeleton height="160px" /> : settings.isError || !settings.data ? (
          <MessageBanner type="error" action={<Button size="compact" onClick={() => void settings.refetch()}>{t('common.retry')}</Button>}>{t('boardSettings.loadFailed')}</MessageBanner>
        ) : <SectionBody key={section} section={current.id} board={b} settings={settings.data} />}
      </div>
    </div>
  );
}

function SectionBody({ section, board, settings }: { section: Section; board: Board; settings: Settings }) {
  switch (section) {
    case 'general': return <General board={board} settings={settings} />;
    case 'columns': return <Columns board={board} />;
    case 'swimlanes': return <Swimlanes board={board} settings={settings} />;
    case 'quick-filters': return <QuickFilters board={board} settings={settings} />;
    case 'card-colours': return <CardColours board={board} settings={settings} />;
    case 'card-layout': return <CardLayout board={board} settings={settings} />;
    case 'estimation': return <Estimation board={board} settings={settings} />;
    default: return <WorkingDays board={board} settings={settings} />;
  }
}

function useReloadSettings(boardId: number) {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: ['board', boardId, 'settings'] }), queryClient.invalidateQueries({ queryKey: ['board', boardId] })]);
}

const isAll = (q: string, key: string) => !q || q.replace(/\s+/g, ' ').trim().toLowerCase() === `space = ${key.toLowerCase()} order by rank asc`;

function General({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const [name, setName] = useState(board.name);
  const [scope, setScope] = useState<Scope>(board.savedFilter ? 'saved' : isAll(board.filterQuery, board.spaceKey) ? 'all' : 'filter');
  const [saved, setSaved] = useState<{ id: number; name: string } | null>(board.savedFilter ?? null);
  const [filter, setFilter] = useState(isAll(board.filterQuery, board.spaceKey) ? '' : board.filterQuery);
  const [admins, setAdmins] = useState(settings.admins.map((a) => ({ value: String(a.id), label: a.displayName })));
  const [backlog, setBacklog] = useState(board.kanbanBacklog);
  const [days, setDays] = useState(String(board.doneHideDays));
  const [errors, setErrors] = useState<{ name?: string; filter?: string; days?: string }>({});
  const [impact, setImpact] = useState<number | null>(null);
  const loadOptions = useCallback(async (q: string) => (await lookupUsers(q)).map((u) => ({ value: String(u.id), label: u.displayName })), []);
  const newFilter = scope === 'filter' ? filter.trim() : `space = ${board.spaceKey} ORDER BY Rank ASC`;
  const filterChanged = newFilter !== (isAll(board.filterQuery, board.spaceKey) ? `space = ${board.spaceKey} ORDER BY Rank ASC` : board.filterQuery);
  const dirty = name !== board.name || filterChanged || (scope === 'saved' && saved?.id !== board.savedFilter?.id) || (scope !== 'saved' && Boolean(board.savedFilter)) || backlog !== board.kanbanBacklog || days !== String(board.doneHideDays) || admins.map((a) => a.value).join() !== settings.admins.map((a) => String(a.id)).join();
  const kanban = board.type === 'kanban';
  const s = useSave(async () => {
    try {
      await unwrap(api.PATCH('/api/v1/boards/{id}', { params: { path: { id: board.id } }, body: { name: name.trim(), ...(scope === 'saved' && saved ? { savedFilterId: saved.id } : { filterQuery: newFilter, savedFilterId: null }), ...(kanban ? { kanbanBacklog: backlog, doneHideDays: Number(days) } : {}) } }));
      await unwrap(api.PUT('/api/v1/boards/{id}/settings/admins', { params: { path: { id: board.id } }, body: { userIds: admins.map((a) => Number(a.value)) } }));
    } catch (e) {
      if (e instanceof ApiError && e.code === 'BOARD_NAME_TAKEN') setErrors({ name: t('boardAdmin.nameTaken') });
      else if (e instanceof ApiError && e.code === 'INVALID_FILTER') setErrors({ filter: e.fieldErrors[0]?.message });
      throw e;
    }
    await reload();
  });
  const submit = async () => {
    const found: typeof errors = {};
    if (!name.trim()) found.name = t('boardAdmin.nameRequired');
    const d = Number(days);
    if (kanban && (!Number.isInteger(d) || d < 1 || d > 365)) found.days = t('boardAdmin.hideInvalid');
    setErrors(found);
    if (Object.keys(found).length) return;
    if (filterChanged) {
      try {
        const r = await unwrap(api.POST('/api/v1/boards/{id}/settings/filter-impact', { params: { path: { id: board.id } }, body: { filterQuery: newFilter } }));
        if (r.leavingActiveSprints > 0) { setImpact(r.leavingActiveSprints); return; }
      } catch (e) {
        if (e instanceof ApiError && e.code === 'INVALID_FILTER') { setErrors({ filter: e.fieldErrors[0]?.message }); return; }
      }
    }
    await s.go();
  };
  return (
    <form className={`${spaceStyles.form} ${spaceStyles.narrowForm}`} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <ErrorBanner s={s} />
      <TextField label={t('boardAdmin.name')} required value={name} error={errors.name} maxLength={60} onValueChange={(v) => { setName(v); setErrors((x) => ({ ...x, name: undefined })); }} />
      <MultiSelect label={t('boardSettings.admins')} helper={t('boardSettings.adminsHelp')} loadOptions={loadOptions} value={admins} onChange={setAdmins} placeholder={t('boardSettings.addPeople')} />
      <ScopeFields spaceName={board.spaceKey} scope={scope} onScope={setScope} filter={filter} onFilter={(v) => { setFilter(v); setErrors((x) => ({ ...x, filter: undefined })); }} saved={saved} onSaved={setSaved} error={errors.filter} />
      {kanban && (
        <>
          <div>
            <Toggle label={t('boardAdmin.backlogToggle')} checked={backlog} onCheckedChange={setBacklog} />
            <p className={styles.meta}>{t('boardAdmin.backlogHelp', { column: board.columns[0]?.name ?? t('boardAdmin.backlogHelpGeneric') })}</p>
          </div>
          <TextField label={t('boardAdmin.hideAfter')} inputMode="numeric" value={days} error={errors.days} helper={t('boardAdmin.hideHelp')} onValueChange={(v) => { setDays(v); setErrors((x) => ({ ...x, days: undefined })); }} />
        </>
      )}
      <div className={spaceStyles.footerRow} style={{ alignItems: 'center' }}>
        <Button type="submit" variant="primary" loading={s.saving} disabled={!dirty}>{t('boardSettings.save')}</Button>
        {s.saved && <span role="status" className={styles.meta}>{t('boardSettings.saved')}</span>}
      </div>
      {impact !== null && (
        <Modal open onOpenChange={(o) => { if (!o) setImpact(null); }} size="small" title={t('boardSettings.filterTitle')}
          footer={<><Button variant="subtle" onClick={() => setImpact(null)}>{t('common.cancel')}</Button><Button variant="primary" onClick={() => { setImpact(null); void s.go(); }}>{t('boardSettings.saveFilter')}</Button></>}>
          {t('boardSettings.filterImpact', { count: impact })}
        </Modal>
      )}
    </form>
  );
}

function Columns({ board }: { board: Board }) {
  const [params, setParams] = useSearchParams();
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <p>{t('boardAdmin.columnsSentence')}</p>
      <div><Button onClick={() => setParams((p) => { const n = new URLSearchParams(p); n.set('dialog', 'columns'); return n; })}>{t('boardAdmin.configureColumns')}</Button></div>
      {params.get('dialog') === 'columns' && <ConfigureColumns boardId={board.id} onClose={() => setParams((p) => { const n = new URLSearchParams(p); n.delete('dialog'); return n; })} />}
    </div>
  );
}

/** Ordered rows with up and down buttons, remove, and server errors by row. */
function Rows<T>({ rows, onChange, render, labelOf }: {
  rows: T[]; onChange: (rows: T[]) => void; render: (row: T, set: (patch: Partial<T>) => void, i: number) => ReactNode; labelOf: (row: T, i: number) => string; errors?: Record<string, string>; field?: string;
}) {
  const move = (i: number, d: number) => { const n = [...rows]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n); };
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
      {rows.map((row, i) => (
        <li key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }} aria-label={t('boardSettings.row', { n: i + 1 })}>
          <div style={{ display: 'flex', gap: 8, flex: 1, flexWrap: 'wrap' }}>{render(row, (patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r))), i)}</div>
          <Button variant="icon" size="compact" label={t('boardSettings.moveUp', { name: labelOf(row, i) })} disabled={i === 0} icon={<ArrowUp size={16} aria-hidden="true" />} onClick={() => move(i, -1)} />
          <Button variant="icon" size="compact" label={t('boardSettings.moveDown', { name: labelOf(row, i) })} disabled={i === rows.length - 1} icon={<ArrowDown size={16} aria-hidden="true" />} onClick={() => move(i, 1)} />
          <Button variant="icon" size="compact" label={`${t('boardSettings.remove')} ${labelOf(row, i)}`} icon={<X size={16} aria-hidden="true" />} onClick={() => onChange(rows.filter((_, j) => j !== i))} />
        </li>
      ))}
    </ul>
  );
}

function Swimlanes({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const [base, setBase] = useState(settings.swimlanes.base);
  const [rows, setRows] = useState(settings.swimlanes.queries);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = base !== settings.swimlanes.base || JSON.stringify(rows) !== JSON.stringify(settings.swimlanes.queries);
  const s = useSave(async () => {
    setErrors({});
    const found: Record<string, string> = {};
    if (base === 'queries') rows.forEach((r, i) => { if (!r.name.trim()) found[`queries.${i}.name`] = t('boardSettings.nameRequired'); if (!r.query.trim()) found[`queries.${i}.query`] = t('boardSettings.queryRequired'); });
    if (Object.keys(found).length) { setErrors(found); throw new Error('invalid'); }
    try { await unwrap(api.PUT('/api/v1/boards/{id}/settings/swimlanes', { params: { path: { id: board.id } }, body: { base, queries: base === 'queries' ? rows : [] } })); } catch (e) { setErrors(rowErrors(e)); throw e; }
    await reload();
  });
  const label: Record<string, StringKey> = { assignee: 'boardSettings.baseAssignee', epic: 'boardSettings.baseEpic', subtask: 'boardSettings.baseSubtask', queries: 'boardSettings.baseQueries', none: 'boardSettings.baseNone' };
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <ErrorBanner s={s} />
      <div>
        <div className={spaceStyles.groupLabel} id="sl-base">{t('boardSettings.baseOn')}</div>
        <RadioGroup aria-labelledby="sl-base" value={base} onValueChange={(v) => setBase(v as typeof base)} options={(['assignee', 'epic', 'subtask', 'queries', 'none'] as const).map((v) => ({ value: v, label: t(label[v]) }))} />
      </div>
      {base === 'queries' && (
        <>
          <Rows rows={rows} onChange={setRows} errors={errors} field="queries" labelOf={(r, i) => r.name || t('boardSettings.row', { n: i + 1 })}
            render={(r, set, i) => (<>
              <TextField label={t('boardSettings.name')} required value={r.name} maxLength={60} error={errors[`queries.${i}.name`]} onValueChange={(v) => set({ name: v })} />
              <TextField label={t('boardSettings.query')} required value={r.query} error={errors[`queries.${i}.query`]} onValueChange={(v) => set({ query: v })} />
            </>)} />
          <div><Button onClick={() => setRows([...rows, { name: '', query: '' }])}>{t('boardSettings.addSwimlane')}</Button></div>
          <p className={styles.meta}>{t('boardSettings.everythingElse')}</p>
        </>
      )}
      <SaveBar s={s} dirty={dirty} />
    </div>
  );
}

function QuickFilters({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const [rows, setRows] = useState(settings.quickFilters);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = JSON.stringify(rows) !== JSON.stringify(settings.quickFilters);
  const s = useSave(async () => {
    setErrors({});
    const found: Record<string, string> = {};
    rows.forEach((r, i) => { if (!r.name.trim()) found[`filters.${i}.name`] = t('boardSettings.nameRequired'); if (!r.query.trim()) found[`filters.${i}.query`] = t('boardSettings.queryRequired'); });
    if (Object.keys(found).length) { setErrors(found); throw new Error('invalid'); }
    try { await unwrap(api.PUT('/api/v1/boards/{id}/settings/quick-filters', { params: { path: { id: board.id } }, body: { filters: rows.map((r) => ({ ...r, description: r.description?.trim() || null })) } })); } catch (e) { setErrors(rowErrors(e)); throw e; }
    await reload();
  });
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <ErrorBanner s={s} />
      {rows.length === 0 ? <EmptyState variant="compact" icon={Filter} title={t('boardSettings.noFiltersTitle')} description={t('boardSettings.noFiltersBody')} /> : (
        <Rows rows={rows} onChange={setRows} errors={errors} field="filters" labelOf={(r, i) => r.name || t('boardSettings.row', { n: i + 1 })}
          render={(r, set, i) => (<>
            <TextField label={t('boardSettings.name')} required value={r.name} maxLength={40} error={errors[`filters.${i}.name`]} onValueChange={(v) => set({ name: v })} />
            <TextField label={t('boardSettings.query')} required value={r.query} error={errors[`filters.${i}.query`]} onValueChange={(v) => set({ query: v })} />
            <TextField label={t('boardSettings.description')} value={r.description ?? ''} onValueChange={(v) => set({ description: v })} />
          </>)} />
      )}
      <div><Button disabled={rows.length >= 20} disabledReason={rows.length >= 20 ? t('boardSettings.max', { n: 20 }) : undefined} onClick={() => setRows([...rows, { name: '', query: '', description: null }])}>{t('boardSettings.addFilter')}</Button></div>
      <SaveBar s={s} dirty={dirty} />
    </div>
  );
}

function CardColours({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const [by, setBy] = useState(settings.cardColors.by);
  const [rows, setRows] = useState(settings.cardColors.rules);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = by !== settings.cardColors.by || JSON.stringify(rows) !== JSON.stringify(settings.cardColors.rules);
  const s = useSave(async () => {
    setErrors({});
    try { await unwrap(api.PUT('/api/v1/boards/{id}/settings/card-colors', { params: { path: { id: board.id } }, body: { by, rules: by === 'queries' ? rows : [] } })); } catch (e) { setErrors(rowErrors(e)); throw e; }
    await reload();
  });
  const label: Record<string, StringKey> = { none: 'boardSettings.byNone', priority: 'boardSettings.byPriority', work_type: 'boardSettings.byWorkType', assignee: 'boardSettings.byAssignee', epic: 'boardSettings.byEpic', queries: 'boardSettings.byQueries' };
  const colourOptions = COLOURS.map((c) => ({ value: c, label: t(`boardSettings.${c}` as 'boardSettings.grey') }));
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <ErrorBanner s={s} />
      <div>
        <div className={spaceStyles.groupLabel} id="cc-by">{t('boardSettings.colourBy')}</div>
        <RadioGroup aria-labelledby="cc-by" value={by} onValueChange={(v) => setBy(v as typeof by)} options={(['none', 'priority', 'work_type', 'assignee', 'epic', 'queries'] as const).map((v) => ({ value: v, label: t(label[v]) }))} />
      </div>
      {by === 'queries' && (
        <>
          <Rows rows={rows} onChange={setRows} errors={errors} field="rules" labelOf={(r, i) => r.query || t('boardSettings.row', { n: i + 1 })}
            render={(r, set, i) => (<>
              <Select label={t('boardSettings.colour')} options={colourOptions} value={colourOptions.find((o) => o.value === r.color) ?? { value: r.color, label: r.color }} onChange={(o) => o && set({ color: o.value })} />
              <TextField label={t('boardSettings.query')} required value={r.query} error={errors[`rules.${i}.query`]} onValueChange={(v) => set({ query: v })} />
            </>)} />
          <div><Button onClick={() => setRows([...rows, { color: 'blue', query: '' }])}>{t('boardSettings.addRule')}</Button></div>
        </>
      )}
      <div>
        <div className={spaceStyles.groupLabel}>{t('boardSettings.preview')}</div>
        <div className={styles.card} aria-label={t('boardSettings.previewCard')} style={by === 'none' ? undefined : { borderLeft: `4px solid var(--color-avatar-palette-${PALETTE[by === 'queries' ? rows[0]?.color ?? 'blue' : 'blue'] ?? 0})`, maxWidth: 240 }}>
          <p className={styles.summary}>{t('boardSettings.previewCard')}</p>
        </div>
      </div>
      <SaveBar s={s} dirty={dirty} />
    </div>
  );
}

const FIELDS = ['labels', 'due_date', 'fix_versions', 'components', 'story_points', 'reporter'] as const;
const FIELD_NAMES: Record<(typeof FIELDS)[number], string> = { labels: 'Labels', due_date: 'Due date', fix_versions: 'Fix versions', components: 'Components', story_points: 'Story points', reporter: 'Reporter' };

function CardLayout({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const scrum = board.type === 'scrum';
  const pages = scrum ? ([['backlog', 'boardSettings.pageBacklog'], ['activeSprints', 'boardSettings.pageSprints']] as const) : ([['board', 'boardSettings.pageBoard']] as const);
  const [layout, setLayout] = useState(settings.cardLayout);
  const [page, setPage] = useState<(typeof pages)[number][0]>(pages[0][0]);
  const dirty = JSON.stringify(layout) !== JSON.stringify(settings.cardLayout);
  const s = useSave(async () => {
    await unwrap(api.PUT('/api/v1/boards/{id}/settings/card-layout', { params: { path: { id: board.id } }, body: layout }));
    await reload();
  });
  const defs = useCustomFieldDefs();
  const list = layout[page] as string[];
  const set = (next: string[]) => setLayout({ ...layout, [page]: next } as typeof layout);
  const fieldName = (f: string) => FIELD_NAMES[f as (typeof FIELDS)[number]] ?? (f.startsWith('cf:') ? defs.find((d) => `cf:${d.id}` === f)?.name ?? f : f);
  const all = [...FIELDS.map((f) => ({ value: f as string, label: FIELD_NAMES[f] })), ...defs.map((d) => ({ value: `cf:${d.id}`, label: t('boardSettings.customFieldOption', { name: d.name }) }))];
  const available = (current: string) => all.filter((o) => o.value === current || !list.includes(o.value));
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <ErrorBanner s={s} />
      <div role="tablist" style={{ display: 'flex', gap: 8 }}>
        {pages.map(([id, label]) => <Button key={id} role="tab" aria-selected={page === id} selected={page === id} onClick={() => setPage(id)}>{t(label)}</Button>)}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {list.map((f, i) => (
          <li key={f} style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
            <Select label={t('boardSettings.field')} options={available(f)} value={{ value: f, label: fieldName(f) }} onChange={(o) => o && set(list.map((x, j) => (j === i ? o.value : x)))} />
            <Button variant="icon" size="compact" label={t('boardSettings.removeField', { field: fieldName(f) })} icon={<X size={16} aria-hidden="true" />} onClick={() => set(list.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ul>
      <div>
        <Button disabled={list.length >= 3} disabledReason={list.length >= 3 ? t('boardSettings.fieldLimit') : undefined} onClick={() => set([...list, FIELDS.find((f) => !list.includes(f)) as string])}>{t('boardSettings.addField')}</Button>
        {list.length >= 3 && <p className={styles.meta}>{t('boardSettings.fieldLimit')}</p>}
      </div>
      <SaveBar s={s} dirty={dirty} />
    </div>
  );
}

function Estimation({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const [stat, setStat] = useState(settings.estimation.statistic);
  const [track, setTrack] = useState(settings.estimation.timeTracking);
  const [fieldId, setFieldId] = useState<number | null>(settings.estimation.customFieldId);
  const defs = useCustomFieldDefs();
  const numberFields = defs.filter((d) => d.type === 'number');
  const fieldOptions = numberFields.map((d) => ({ value: String(d.id), label: d.name }));
  const fieldOption = fieldId === null ? null : fieldOptions.find((o) => o.value === String(fieldId)) ?? { value: String(fieldId), label: `#${fieldId}` };
  const missingField = stat === 'custom_field' && fieldId === null;
  const dirty = stat !== settings.estimation.statistic || track !== settings.estimation.timeTracking || (stat === 'custom_field' && fieldId !== settings.estimation.customFieldId);
  const s = useSave(async () => {
    await unwrap(api.PUT('/api/v1/boards/{id}/settings/estimation', { params: { path: { id: board.id } }, body: { statistic: stat, customFieldId: stat === 'custom_field' ? fieldId : null, timeTracking: track } }));
    await reload();
  });
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <ErrorBanner s={s} />
      <div>
        <div className={spaceStyles.groupLabel} id="est-stat">{t('boardSettings.statistic')}</div>
        <RadioGroup aria-labelledby="est-stat" value={stat} onValueChange={(v) => setStat(v as typeof stat)}
          options={[{ value: 'original_estimate', label: t('boardSettings.statOriginal') }, { value: 'story_points', label: t('boardSettings.statPoints') }, { value: 'issue_count', label: t('boardSettings.statCount') }, { value: 'custom_field', label: t('boardSettings.statCustom') }]} />
        <p className={styles.meta}>{t('boardSettings.statHelp')}</p>
        {stat === 'custom_field' && (numberFields.length === 0 && fieldId === null
          ? <p className={styles.meta}>{t('boardSettings.noNumberFields')}</p>
          : <Select label={t('boardSettings.estimateField')} required options={fieldOptions} value={fieldOption} error={missingField ? t('boardSettings.estimateFieldRequired') : undefined} onChange={(o) => setFieldId(o ? Number(o.value) : null)} />)}
      </div>
      {stat !== settings.estimation.statistic && <MessageBanner type="information">{t('boardSettings.statChanged')}</MessageBanner>}
      <div>
        <Toggle label={t('boardSettings.trackTime')} checked={track} onCheckedChange={setTrack} />
        <p className={styles.meta}>{t('boardSettings.trackTimeHelp')}</p>
      </div>
      <SaveBar s={s} dirty={dirty} disabled={missingField} />
    </div>
  );
}

const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
function WorkingDays({ board, settings }: { board: Board; settings: Settings }) {
  const reload = useReloadSettings(board.id);
  const [days, setDays] = useState(settings.workingDays.days);
  const [dates, setDates] = useState(settings.workingDays.nonWorkingDates);
  const [newDate, setNewDate] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string>();
  const dirty = days.slice().sort().join() !== settings.workingDays.days.slice().sort().join() || JSON.stringify(dates) !== JSON.stringify(settings.workingDays.nonWorkingDates);
  const s = useSave(async () => {
    if (days.length === 0) { setError(t('boardSettings.pickOne')); throw new Error('invalid'); }
    setError(undefined);
    await unwrap(api.PUT('/api/v1/boards/{id}/settings/working-days', { params: { path: { id: board.id } }, body: { days, nonWorkingDates: dates } }));
    await reload();
  });
  return (
    <div className={`${spaceStyles.form} ${spaceStyles.narrowForm}`}>
      <ErrorBanner s={s} />
      <div role="group" aria-labelledby="wd-days">
        <div className={spaceStyles.groupLabel} id="wd-days">{t('boardSettings.days')}</div>
        {DAY_KEYS.map((k, i) => (
          <Checkbox key={k} label={t(`boardSettings.${k}` as 'boardSettings.mon')} checked={days.includes(i + 1)} onCheckedChange={(v) => setDays(v === true ? [...days, i + 1].sort() : days.filter((d) => d !== i + 1))} />
        ))}
        {error && <div role="alert" className={spaceStyles.helper} style={{ color: 'var(--color-danger-default)' }}>{error}</div>}
        <p className={styles.meta}>{t('boardSettings.daysHelp')}</p>
      </div>
      <div>
        <div className={spaceStyles.groupLabel}>{t('boardSettings.nonWorking')}</div>
        {dates.length === 0 && <p className={styles.meta}>{t('boardSettings.noDates')}</p>}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {dates.slice().sort((a, b) => a.date.localeCompare(b.date)).map((d) => (
            <li key={d.date} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span>{d.date}</span><span className={styles.meta}>{d.name}</span>
              <Button variant="icon" size="compact" label={`${t('boardSettings.remove')} ${d.date}`} icon={<X size={16} aria-hidden="true" />} onClick={() => setDates(dates.filter((x) => x.date !== d.date))} />
            </li>
          ))}
        </ul>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 8 }}>
          <DatePicker label={t('boardSettings.date')} value={newDate} onChange={setNewDate} />
          <TextField label={t('boardSettings.name')} value={newName} onValueChange={setNewName} />
          <Button disabled={!newDate || dates.some((d) => d.date === newDate)} onClick={() => { if (newDate) { setDates([...dates, { date: newDate, name: newName.trim() || null }]); setNewDate(null); setNewName(''); } }}>{t('boardSettings.addDate')}</Button>
        </div>
      </div>
      <SaveBar s={s} dirty={dirty} />
    </div>
  );
}
