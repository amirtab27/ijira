import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChartLine, ChartPie, ListFilter, TrendingDown, User, Activity as ActivityIcon, type LucideIcon } from 'lucide-react';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, Checkbox, ConfirmDialog, MessageBanner, Modal, MultiSelect, RadioGroup, Select, Skeleton, TextArea, TextField, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { formatDateRange } from '../../lib/format';
import { LAYOUTS, columnsOf, useGadgetCatalogue, type Dashboard, type DashboardSummary, type Gadget, type GadgetType, type Layout } from './data';
import { gadgetName } from './Gadget';
import styles from './dashboards.module.css';

export const layoutLabel = (l: Layout): string => t(`dashboards.layout_${l}` as 'dashboards.layout_one');

/** Create and edit details (dashboards.md 4.1 and 4.2). */
export function DashboardDialog({ dashboard, onClose, onDone }: { dashboard?: DashboardSummary | Dashboard; onClose: () => void; onDone: (d: ApiSchemas['DashboardDto'] | ApiSchemas['DashboardSummaryDto']) => void }) {
  const [name, setName] = useState(dashboard?.name ?? '');
  const [description, setDescription] = useState(dashboard?.description ?? '');
  const [layout, setLayout] = useState<Layout>(dashboard?.layout ?? 'two_equal');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const layouts: SelectOption[] = LAYOUTS.map((l) => ({ value: l, label: layoutLabel(l) }));
  const submit = async () => {
    setFailure(null);
    if (!name.trim()) { setError(t('dashboards.nameRequired')); return; }
    setSaving(true);
    try {
      const done = dashboard
        ? await unwrap(api.PATCH('/api/v1/dashboards/{id}', { params: { path: { id: dashboard.id } }, body: { name: name.trim(), description: description.trim() || null } }))
        : await unwrap(api.POST('/api/v1/dashboards', { body: { name: name.trim(), description: description.trim() || null, layout } }));
      onDone(done);
    } catch (e) {
      setSaving(false);
      if (e instanceof ApiError && e.code === 'NAME_TAKEN') setError(t('dashboards.nameTaken'));
      else setFailure(t('dashboards.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(dashboard ? 'dashboards.editTitle' : 'dashboards.createTitle')} submitting={saving} error={failure} onSubmit={() => void submit()}
      dirty={name !== (dashboard?.name ?? '') || description !== (dashboard?.description ?? '')}
      footer={<><Button variant="subtle" disabled={saving} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={() => void submit()}>{t(dashboard ? 'common.save' : 'dashboards.createTitle')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('dashboards.name')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={80} autoFocus />
        <TextArea label={t('dashboards.description')} rows={2} value={description} onValueChange={setDescription} maxLength={300} />
        {!dashboard && <Select label={t('dashboards.layout')} options={layouts} value={layouts.find((o) => o.value === layout) ?? null} onChange={(o) => { if (o) setLayout(o.value as Layout); }} />}
      </form>
    </Modal>
  );
}

export function DeleteDashboardDialog({ dashboard, onClose, onDone }: { dashboard: DashboardSummary | Dashboard; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try { await unwrap(api.DELETE('/api/v1/dashboards/{id}', { params: { path: { id: dashboard.id } } })); onDone(); } catch { setBusy(false); setFailure(t('dashboards.deleteFailed')); }
  };
  return (
    <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('dashboards.deleteTitle', { name: dashboard.name })} confirmLabel={t('dashboards.delete')} destructive submitting={busy} error={failure} onConfirm={() => void run()}>
      <p>{t('dashboards.deleteBody')}{dashboard.isDefault ? ` ${t('dashboards.deleteDefault')}` : ''}</p>
    </ConfirmDialog>
  );
}

/** Share (dashboards.md 7): private, a space, or a group. Always view-only. */
export function ShareDialog({ dashboard, onClose, onDone }: { dashboard: DashboardSummary | Dashboard; onClose: () => void; onDone: () => void }) {
  const [level, setLevel] = useState<ApiSchemas['DashboardSharing']>(dashboard.sharing.level);
  const [spaceKey, setSpaceKey] = useState<string | null>(dashboard.sharing.spaceKey);
  const [groupId, setGroupId] = useState<number | null>(dashboard.sharing.groupId);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const spaces = useQuery({ queryKey: ['spaces', 'share'], retry: false, queryFn: () => unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: 100, sort: 'name', dir: 'asc' } } })) });
  const groups = useQuery({ queryKey: ['groups', 'share'], retry: false, queryFn: () => unwrap(api.GET('/api/v1/groups', { params: { query: { limit: 100 } } })) });
  const spaceOptions: SelectOption[] = (spaces.data?.items ?? []).map((s) => ({ value: s.key, label: `${s.name} (${s.key})` }));
  const groupOptions: SelectOption[] = (groups.data?.items ?? []).map((g) => ({ value: String(g.id), label: g.name }));
  const submit = async () => {
    setFailure(null);
    if (level === 'space' && !spaceKey) { setError(t('dashboards.chooseSpace')); return; }
    if (level === 'group' && groupId === null) { setError(t('dashboards.chooseGroup')); return; }
    setSaving(true);
    try {
      await unwrap(api.PUT('/api/v1/dashboards/{id}/sharing', { params: { path: { id: dashboard.id } }, body: { level, ...(level === 'space' ? { spaceKey: spaceKey as string } : {}), ...(level === 'group' ? { groupId: groupId as number } : {}) } }));
      onDone();
    } catch { setSaving(false); setFailure(t('dashboards.shareFailed')); }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t('dashboards.shareTitle', { name: dashboard.name })} submitting={saving} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={saving} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <div className={styles.form}>
        <MessageBanner type="information">{t('dashboards.shareInfo')}</MessageBanner>
        <div>
          <div id="share-level" className={styles.groupLabel}>{t('dashboards.shareWith')}</div>
          <RadioGroup
            aria-labelledby="share-level" value={level} onValueChange={(v) => { setLevel(v as typeof level); setError(undefined); }}
            options={[
              { value: 'private', label: <span>{t('dashboards.private')} <span className={styles.sub}>{t('dashboards.privateNote')}</span></span> },
              { value: 'space', label: <span>{t('dashboards.space')} <span className={styles.sub}>{t('dashboards.spaceNote')}</span></span>, disabled: spaces.isSuccess && spaceOptions.length === 0 },
              { value: 'group', label: <span>{t('dashboards.group')} <span className={styles.sub}>{t('dashboards.groupNote')}</span></span>, disabled: groups.isSuccess && groupOptions.length === 0 },
            ]}
          />
        </div>
        {level === 'space' && <Select label={t('dashboards.space')} required options={spaceOptions} value={spaceOptions.find((o) => o.value === spaceKey) ?? null} onChange={(o) => { setSpaceKey(o?.value ?? null); setError(undefined); }} error={error} />}
        {level === 'group' && <Select label={t('dashboards.group')} required options={groupOptions} value={groupOptions.find((o) => o.value === String(groupId)) ?? null} onChange={(o) => { setGroupId(o ? Number(o.value) : null); setError(undefined); }} error={error} />}
        {spaces.isSuccess && spaceOptions.length === 0 && <p className={styles.sub}>{t('dashboards.noSpaces')}</p>}
        {groups.isSuccess && groupOptions.length === 0 && <p className={styles.sub}>{t('dashboards.noGroups')}</p>}
      </div>
    </Modal>
  );
}

const ICONS: Record<GadgetType, LucideIcon> = { filter_results: ListFilter, assigned_to_me: User, sprint_burndown: TrendingDown, created_vs_resolved: ChartLine, pie_chart: ChartPie, recent_activity: ActivityIcon };

/** Gadget picker (dashboards.md 5): only the gadgets the API offers. */
export function GadgetPicker({ onPick, onClose, error }: { onPick: (type: GadgetType) => void; onClose: () => void; error?: string | null }) {
  const catalogue = useGadgetCatalogue(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const items = (catalogue.data?.items ?? []).filter((g) => (category === 'all' || g.category === category) && `${g.name} ${g.description}`.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="large" title={t('dashboards.pickerTitle')} error={error} footer={<Button variant="subtle" onClick={onClose}>{t('common.cancel')}</Button>}>
      <div className={styles.pickerLayout}>
        <div className={styles.pickerSide}>
          <TextField variant="search" hideLabel label={t('dashboards.searchGadgets')} placeholder={t('dashboards.searchGadgets')} value={search} onValueChange={setSearch} />
          <RadioGroup aria-label={t('dashboards.categories')} value={category} onValueChange={setCategory} options={[{ value: 'all', label: t('dashboards.catAll') }, { value: 'Work items', label: t('dashboards.catWork') }, { value: 'Charts', label: t('dashboards.catCharts') }, { value: 'Activity', label: t('dashboards.catActivity') }]} />
        </div>
        <div className={styles.pickerGrid}>
          {catalogue.isPending && [0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} height="120px" />)}
          {catalogue.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void catalogue.refetch()}>{t('common.retry')}</Button>}>{t('dashboards.cataloguFailed')}</MessageBanner>}
          {catalogue.isSuccess && items.length === 0 && <p className={styles.sentence}>{t('dashboards.noGadgetsMatch')} <Button size="compact" onClick={() => { setSearch(''); setCategory('all'); }}>{t('dashboards.clearSearch')}</Button></p>}
          {items.map((g) => {
            const Icon = ICONS[g.type];
            return (
              <div key={g.type} className={styles.pickerCard}>
                <span className={styles.pickerName}><Icon size={20} aria-hidden="true" />{g.name}</span>
                <span className={styles.sub}>{g.description}</span>
                <Button className={styles.pickerAdd} variant="primary" size="compact" aria-label={t('dashboards.addNamed', { name: g.name })} onClick={() => onPick(g.type)}>{t('dashboards.add')}</Button>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

type Source = { type: 'board' | 'filter'; id: number } | null;

/** Configure (dashboards.md 5.1): the settings the catalogue lists for the gadget, in its order. */
export function ConfigureDialog({ gadget, isNew, canceling, onSave, onCancel }: { gadget: Gadget; isNew: boolean; canceling?: boolean; onSave: (title: string | null, settings: Record<string, unknown>) => Promise<void>; onCancel: () => void }) {
  const catalogue = useGadgetCatalogue(true);
  const def = catalogue.data?.items.find((i) => i.type === gadget.type);
  const [title, setTitle] = useState(gadget.title ?? '');
  const [settings, setSettings] = useState<Record<string, unknown>>(gadget.settings);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const filters = useQuery({ queryKey: ['filters', 'gadget'], retry: false, queryFn: async () => {
      const [mine, shared] = await Promise.all((['mine', 'shared'] as const).map((tab) => unwrap(api.GET('/api/v1/filters', { params: { query: { tab, limit: 100 } } })).then((r) => r.items, () => [] as ApiSchemas['SavedFilterDto'][])));
      const seen = new Set<number>();
      return [...mine, ...shared].filter((f) => !seen.has(f.id) && seen.add(f.id));
    } });
  const spaces = useQuery({ queryKey: ['spaces', 'gadget'], retry: false, queryFn: () => unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: 100, sort: 'name', dir: 'asc' } } })) });
  const boardId = gadget.type === 'sprint_burndown' ? (settings.boardId as number | undefined) : undefined;
  const sprints = useQuery({ queryKey: ['gadget', 'sprints', boardId], enabled: Boolean(boardId), retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/sprints', { params: { path: { id: boardId as number }, query: { limit: 50 } } })) });
  const boards = useMemo(() => (spaces.data?.items ?? []).flatMap((s) => s.boards.map((b) => ({ ...b, space: s.name }))), [spaces.data]);
  const set = (key: string, value: unknown) => { setSettings((s) => ({ ...s, [key]: value })); setErrors((e) => ({ ...e, [key]: '' })); };
  useEffect(() => { /* defaults come from the API with the gadget */ }, []);

  const submit = async () => {
    setFailure(null);
    const found: Record<string, string> = {};
    for (const s of def?.settings ?? []) {
      if (!s.required) continue;
      const v = settings[s.key];
      if (v === null || v === undefined || v === '') found[s.key] = t('dashboards.chooseA', { thing: s.label.toLowerCase() });
    }
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try { await onSave(title.trim() || null, settings); } catch { setSaving(false); setFailure(t('dashboards.saveFailed')); }
  };
  const control = (s: ApiSchemas['GadgetSettingDto']) => {
    const value = settings[s.key];
    const err = errors[s.key] || undefined;
    switch (s.kind) {
      case 'filter': {
        const opts: SelectOption[] = (filters.data ?? []).map((f) => ({ value: String(f.id), label: f.name, description: f.owner?.displayName }));
        return <Select key={s.key} label={s.label} required={s.required} options={opts} value={opts.find((o) => o.value === String(value)) ?? null} error={err} onChange={(o) => set(s.key, o ? Number(o.value) : null)} />;
      }
      case 'board': {
        const opts: SelectOption[] = boards.filter((b) => b.type === 'scrum').map((b) => ({ value: String(b.id), label: `${b.name} (${b.space})` }));
        return <Select key={s.key} label={s.label} required={s.required} options={opts} value={opts.find((o) => o.value === String(value)) ?? null} error={err} onChange={(o) => { set(s.key, o ? Number(o.value) : null); set('sprintId', null); }} />;
      }
      case 'sprint': {
        if (settings.sprintMode !== 'specific') return null;
        const opts: SelectOption[] = (sprints.data?.items ?? []).filter((x) => x.state !== 'future').map((x) => ({ value: String(x.id), label: `${x.name}${x.startDate && x.endDate ? ` · ${formatDateRange(x.startDate, x.endDate)}` : ''}` }));
        return <Select key={s.key} label={s.label} options={opts} value={opts.find((o) => o.value === String(value)) ?? null} onChange={(o) => set(s.key, o ? Number(o.value) : null)} />;
      }
      case 'source': {
        const src = (value as Source) ?? null;
        const kind = src?.type ?? 'board';
        const opts: SelectOption[] = kind === 'board' ? boards.map((b) => ({ value: String(b.id), label: `${b.name} (${b.space})` })) : (filters.data ?? []).map((f) => ({ value: String(f.id), label: f.name }));
        return (
          <div key={s.key}>
            <div id={`src-${s.key}`} className={styles.groupLabel}>{s.label} *</div>
            <RadioGroup aria-labelledby={`src-${s.key}`} value={kind} onValueChange={(v) => set(s.key, { type: v, id: null })} options={[{ value: 'board', label: t('dashboards.sourceBoard') }, { value: 'filter', label: t('dashboards.sourceFilter') }]} />
            <Select label={t(kind === 'board' ? 'dashboards.sourceBoard' : 'dashboards.sourceFilter')} hideLabel options={opts} value={opts.find((o) => o.value === String(src?.id)) ?? null} error={err} onChange={(o) => set(s.key, o ? { type: kind, id: Number(o.value) } : { type: kind, id: null })} />
          </div>
        );
      }
      case 'select': {
        const opts: SelectOption[] = s.options.map((o) => ({ value: o, label: s.key === 'sprintMode' ? t(o === 'active' ? 'dashboards.activeSprint' : 'dashboards.specificSprint') : s.key === 'groupBy' ? t(`reports.group_${o}` as 'reports.group_day') : s.key === 'by' ? t(`reports.field_${o}` as 'reports.field_status') : s.key === 'days' ? t('reports.lastDays', { count: Number(o) }) : o }));
        return <Select key={s.key} label={s.label} required={s.required} options={opts} value={opts.find((o) => o.value === String(value)) ?? null} error={err} onChange={(o) => { if (o) set(s.key, Number.isNaN(Number(o.value)) ? o.value : Number(o.value)); }} />;
      }
      case 'multiselect': {
        const opts: SelectOption[] = s.options.map((o) => ({ value: o, label: t(`dashboards.col_${o}` as 'dashboards.col_status') }));
        const chosen = (Array.isArray(value) ? value : []) as string[];
        return <MultiSelect key={s.key} label={s.label} options={opts} value={opts.filter((o) => chosen.includes(o.value))} onChange={(v) => set(s.key, v.map((o) => o.value))} />;
      }
      case 'boolean':
        return <Checkbox key={s.key} label={s.label} checked={value === true} onCheckedChange={(v) => set(s.key, v === true)} />;
      case 'spaces': {
        const opts: SelectOption[] = (spaces.data?.items ?? []).map((sp) => ({ value: sp.key, label: sp.name }));
        const chosen = (Array.isArray(value) ? value : []) as string[];
        return <MultiSelect key={s.key} label={s.label} helper={t('dashboards.allMySpaces')} options={opts} value={opts.filter((o) => chosen.includes(o.value))} onChange={(v) => set(s.key, v.map((o) => o.value))} />;
      }
      default:
        return null;
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o && !saving) onCancel(); }} size="medium" title={t('dashboards.configureTitle', { name: gadgetName(gadget.type) })} submitting={saving || canceling} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={saving} onClick={onCancel}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} onClick={() => void submit()}>{t(isNew ? 'dashboards.addGadget' : 'common.save')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('dashboards.gadgetTitle')} placeholder={gadgetName(gadget.type)} value={title} onValueChange={setTitle} maxLength={60} autoFocus />
        {catalogue.isPending && <Skeleton height="80px" />}
        {def?.settings.map((s) => control(s))}
      </form>
    </Modal>
  );
}

export const columnLabel = (n: number): string => t('dashboards.columnN', { n: n + 1 });
export { columnsOf };
