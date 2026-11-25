import { useQueryClient } from '@tanstack/react-query';
import { Info, LayoutDashboard, MoreHorizontal, Rows3, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, unwrap } from '../../api/client';
import { usePageTitle } from '../../app/session';
import { Breadcrumbs, Button, ConfirmDialog, DropdownMenu, EmptyState, MessageBanner, Select, Skeleton, Tag, Tooltip, useToast, type MenuEntry, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { ConfigureDialog, DashboardDialog, DeleteDashboardDialog, GadgetPicker, ShareDialog, layoutLabel } from './dialogs';
import { DashboardGrid, arrange } from './DashboardGrid';
import { gadgetName } from './Gadget';
import { LAYOUTS, columnsOf, dashboardsKey, useDashboard, useGadgetCatalogue, type Dashboard, type Gadget, type GadgetType, type Layout } from './data';
import styles from './dashboards.module.css';

const FIVE_MINUTES = 5 * 60_000;

/** Refetch every gadget when the browser tab comes back after 5 minutes away (dashboards.md 3.4). There is no live push. */
export function useRefreshOnFocus(refresh: () => void): void {
  const hiddenAt = useRef<number | null>(null);
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else if (hiddenAt.current !== null && Date.now() - hiddenAt.current > FIVE_MINUTES) { hiddenAt.current = null; refresh(); }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [refresh]);
}

const same = (a: number[][], b: number[][]) => JSON.stringify(a) === JSON.stringify(b);

/** /dashboards/ID (dashboards.md 3): the owner's page with add, layout and share, or a view-only page for someone it is shared with. */
export function DashboardPage() {
  const { id: raw } = useParams();
  const id = Number(raw);
  const query = useDashboard(id);
  const d = query.data;
  usePageTitle(d?.name ?? t('dashboards.page'));
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const catalogue = useGadgetCatalogue(Boolean(d?.canEdit));
  const [dialog, setDialog] = useState<'edit' | 'share' | 'delete' | 'picker' | null>(null);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [configuring, setConfiguring] = useState<{ gadget: Gadget; isNew: boolean } | null>(null);
  const [removing, setRemoving] = useState<Gadget | null>(null);
  const [editState, setEditState] = useState<{ layout: Layout; columns: number[][] } | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [layoutError, setLayoutError] = useState<'failed' | 'changed' | null>(null);
  const [live, setLive] = useState('');
  const [focusId, setFocusId] = useState<number | null>(null);
  const titles = useRef(new Map<number, HTMLElement>());
  const addButton = useRef<HTMLButtonElement>(null);

  const refreshAll = () => void queryClient.invalidateQueries({ queryKey: [...dashboardsKey, id, 'gadget'] });
  useRefreshOnFocus(refreshAll);
  useEffect(() => {
    if (focusId !== null) {
      const el = titles.current.get(focusId);
      if (el) { el.scrollIntoView?.({ block: 'nearest' }); el.focus(); setFocusId(null); }
    }
  }, [focusId, d]);

  if (query.isPending) return <div className={styles.page} aria-busy="true"><Skeleton width="40%" height="var(--space-300)" /><div className={styles.grid} style={{ gridTemplateColumns: '1fr 1fr' }}><Skeleton height="200px" /><Skeleton height="200px" /></div></div>;
  if (query.isError) return <PageState kind={pageStateFor(query.error)} onRetry={() => void query.refetch()} />;
  const dash = query.data as Dashboard;
  const owner = dash.canEdit;
  const refreshDash = () => queryClient.invalidateQueries({ queryKey: dashboardsKey });
  const maxed = (catalogue.data?.maxGadgets ?? 20) <= dash.gadgets.length;

  const setDefault = async (on: boolean) => {
    try {
      await unwrap(api.PUT('/api/v1/dashboards/{id}/default', { params: { path: { id: dash.id } }, body: { isDefault: on } }));
      await refreshDash();
      toast.show({ type: 'success', message: on ? t('dashboards.nowDefault', { name: dash.name }) : t('dashboards.noLongerDefault', { name: dash.name }) });
    } catch { toast.show({ type: 'error', message: t('dashboards.actionFailed') }); }
  };
  const copy = async () => {
    try { const c = await unwrap(api.POST('/api/v1/dashboards/{id}/copy', { params: { path: { id: dash.id } }, body: {} })); await refreshDash(); toast.show({ type: 'success', message: t('dashboards.copied', { name: c.name }) }); navigate(`/dashboards/${c.id}`); } catch { toast.show({ type: 'error', message: t('dashboards.actionFailed') }); }
  };
  const addGadget = async (type: GadgetType) => {
    setPickerError(null);
    const def = catalogue.data?.items.find((i) => i.type === type);
    try {
      const g = await unwrap(api.POST('/api/v1/dashboards/{id}/gadgets', { params: { path: { id: dash.id } }, body: { type, settings: {} } }));
      await refreshDash();
      setDialog(null);
      if (def?.settings.some((s) => s.required)) setConfiguring({ gadget: g, isNew: true });
      else { setFocusId(g.id); setLive(t('dashboards.gadgetAdded', { name: gadgetName(type) })); }
    } catch (e) { setPickerError(e instanceof ApiError && e.code === 'TOO_MANY_GADGETS' ? t('dashboards.tooMany', { max: catalogue.data?.maxGadgets ?? 20 }) : t('dashboards.addFailed')); }
  };
  const cancelNew = async (g: Gadget) => { try { await unwrap(api.DELETE('/api/v1/dashboards/{id}/gadgets/{gadgetId}', { params: { path: { id: dash.id, gadgetId: g.id } } })); } catch { /* the gadget stays unconfigured */ } await refreshDash(); setConfiguring(null); };
  const saveConfigure = async (title: string | null, settings: Record<string, unknown>) => {
    const g = configuring as { gadget: Gadget; isNew: boolean };
    await unwrap(api.PATCH('/api/v1/dashboards/{id}/gadgets/{gadgetId}', { params: { path: { id: dash.id, gadgetId: g.gadget.id } }, body: { title, settings } }));
    await refreshDash();
    setConfiguring(null);
    if (g.isNew) { setFocusId(g.gadget.id); setLive(t('dashboards.gadgetAdded', { name: title ?? gadgetName(g.gadget.type) })); }
  };
  const remove = async () => {
    const g = removing as Gadget;
    try { await unwrap(api.DELETE('/api/v1/dashboards/{id}/gadgets/{gadgetId}', { params: { path: { id: dash.id, gadgetId: g.id } } })); await refreshDash(); toast.show({ type: 'success', message: t('dashboards.removedToast', { title: g.title ?? gadgetName(g.type) }) }); setRemoving(null); setEditState((s) => (s ? { ...s, columns: s.columns.map((c) => c.filter((x) => x !== g.id)) } : s)); } catch { toast.show({ type: 'error', message: t('dashboards.actionFailed') }); setRemoving(null); }
  };

  const startEdit = () => { setLayoutError(null); setEditState({ layout: dash.layout, columns: arrange(dash.gadgets, dash.layout) }); setLive(t('dashboards.editingLayout')); };
  const changeLayout = (layout: Layout) => setEditState((s) => {
    if (!s) return s;
    const n = columnsOf(layout);
    const cols = s.columns.map((c) => [...c]);
    while (cols.length < n) cols.push([]);
    while (cols.length > n) { const gone = cols.pop() as number[]; cols[cols.length - 1].push(...gone); }
    return { layout, columns: cols };
  });
  const dirty = editState ? editState.layout !== dash.layout || !same(editState.columns, arrange(dash.gadgets, dash.layout)) : false;
  const saveLayout = async () => {
    if (!editState) return;
    setSaving(true); setLayoutError(null);
    try {
      await unwrap(api.PUT('/api/v1/dashboards/{id}/layout', { params: { path: { id: dash.id } }, body: { layout: editState.layout, columns: editState.columns, expectedUpdatedAt: dash.updatedAt } }));
      await refreshDash(); setEditState(null); setLive(t('dashboards.layoutSaved'));
    } catch (e) { setLayoutError(e instanceof ApiError && e.code === 'DASHBOARD_CHANGED' ? 'changed' : 'failed'); } finally { setSaving(false); }
  };

  const menu: MenuEntry[] = owner
    ? [
      { id: 'edit', label: t('dashboards.editDetails'), onSelect: () => setDialog('edit') },
      { id: 'default', label: t(dash.isDefault ? 'dashboards.removeDefault' : 'dashboards.setDefault'), onSelect: () => void setDefault(!dash.isDefault) },
      { id: 'refresh', label: t('dashboards.refreshAll'), onSelect: refreshAll },
      { id: 'delete', label: t('dashboards.delete'), destructive: true, onSelect: () => setDialog('delete') },
    ]
    : [{ id: 'refresh', label: t('dashboards.refreshAll'), onSelect: refreshAll }];
  const shareText = dash.sharing.level === 'private' ? t('dashboards.private') : dash.sharing.level === 'space' ? t('dashboards.sharedWithSpace', { name: dash.sharing.spaceName ?? '' }) : t('dashboards.sharedWithGroup', { name: dash.sharing.groupName ?? '' });
  const layoutOptions: SelectOption[] = LAYOUTS.map((l) => ({ value: l, label: layoutLabel(l) }));
  const empty = dash.gadgets.length === 0;

  return (
    <div className={styles.page}>
      <Breadcrumbs items={[{ label: t('dashboards.title'), to: '/dashboards' }, { label: dash.name }]} />
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <h1 tabIndex={-1} className={styles.title}>{dash.name}</h1>
          {dash.isDefault && <Tag>{t('dashboards.default')}</Tag>}
          {!owner && <Tag>{t('dashboards.sharedTag')}</Tag>}
        </div>
        <div className={styles.actions}>
          {owner && editState && (
            <>
              <Select label={t('dashboards.layout')} hideLabel options={layoutOptions} value={layoutOptions.find((o) => o.value === editState.layout) ?? null} onChange={(o) => { if (o) changeLayout(o.value as Layout); }} />
              <Button variant="subtle" onClick={() => (dirty ? setDiscarding(true) : (setEditState(null), setLive('')))}>{t('common.cancel')}</Button>
              <Button variant="primary" loading={saving} onClick={() => void saveLayout()}>{t('dashboards.saveLayout')}</Button>
            </>
          )}
          {owner && !editState && (
            <>
              <Button ref={addButton} variant="primary" disabled={maxed} disabledReason={maxed ? t('dashboards.maxGadgets', { max: catalogue.data?.maxGadgets ?? 20 }) : undefined} onClick={() => { setPickerError(null); setDialog('picker'); }}>{t('dashboards.addGadget')}</Button>
              <Button icon={<Rows3 size={16} aria-hidden="true" />} onClick={startEdit}>{t('dashboards.editLayout')}</Button>
              <Tooltip content={shareText}><Button icon={<Share2 size={16} aria-hidden="true" />} onClick={() => setDialog('share')}>{t('dashboards.share')}</Button></Tooltip>
            </>
          )}
          {!owner && <Button onClick={() => void copy()}>{t('dashboards.copy')}</Button>}
          {!editState && <DropdownMenu align="end" items={menu} trigger={<Button variant="icon" label={t('dashboards.moreActions')} icon={<MoreHorizontal size={20} aria-hidden="true" />} />} />}
        </div>
      </div>
      {dash.description && <p className={styles.sentence}>{dash.description}</p>}
      {!owner && <p className={styles.infoLine}><Info size={16} aria-hidden="true" />{t('dashboards.viewOnlyInfo', { owner: dash.owner.displayName, with: dash.sharing.level === 'space' ? t('dashboards.spaceName', { name: dash.sharing.spaceName ?? '' }) : t('dashboards.groupName', { name: dash.sharing.groupName ?? '' }) })}</p>}
      {editState && <p className={styles.infoLine}><Info size={16} aria-hidden="true" />{t('dashboards.editInfo')}</p>}
      {layoutError === 'failed' && <MessageBanner type="error">{t('dashboards.layoutFailed')}</MessageBanner>}
      {layoutError === 'changed' && <MessageBanner type="warning" action={<Button size="compact" onClick={() => { setEditState(null); setLayoutError(null); void query.refetch(); }}>{t('dashboards.reload')}</Button>}>{t('dashboards.changedElsewhere')}</MessageBanner>}
      {empty && !editState
        ? <EmptyState icon={LayoutDashboard} title={t('dashboards.emptyTitle')} description={owner ? t('dashboards.emptyOwner') : t('dashboards.emptyViewer', { owner: dash.owner.displayName })} action={owner ? <Button variant="primary" onClick={() => setDialog('picker')}>{t('dashboards.addGadget')}</Button> : undefined} />
        : <DashboardGrid dashboard={dash} canEdit={owner} edit={editState ?? undefined} onConfigure={(g) => setConfiguring({ gadget: g, isNew: false })} onRemove={setRemoving} onMove={(columns, message) => { setEditState((s) => (s ? { ...s, columns } : s)); setLive(message); }} setTitleRef={(gid, el) => { if (el) titles.current.set(gid, el); else titles.current.delete(gid); }} />}
      <div className="sr-only" role="status" aria-live="polite">{live}</div>
      {dialog === 'edit' && <DashboardDialog dashboard={dash} onClose={() => setDialog(null)} onDone={() => { setDialog(null); void refreshDash(); }} />}
      {dialog === 'share' && <ShareDialog dashboard={dash} onClose={() => setDialog(null)} onDone={() => { setDialog(null); void refreshDash(); }} />}
      {dialog === 'delete' && <DeleteDashboardDialog dashboard={dash} onClose={() => setDialog(null)} onDone={() => { void refreshDash(); toast.show({ type: 'success', message: t('dashboards.deleted', { name: dash.name }) }); navigate('/dashboards'); }} />}
      {dialog === 'picker' && <GadgetPicker error={pickerError} onClose={() => setDialog(null)} onPick={(type) => void addGadget(type)} />}
      {configuring && <ConfigureDialog gadget={configuring.gadget} isNew={configuring.isNew} onSave={saveConfigure} onCancel={() => (configuring.isNew ? void cancelNew(configuring.gadget) : setConfiguring(null))} />}
      {removing && <ConfirmDialog open onOpenChange={(o) => { if (!o) setRemoving(null); }} title={t('dashboards.removeTitle', { title: removing.title ?? gadgetName(removing.type) })} confirmLabel={t('dashboards.remove')} destructive onConfirm={() => void remove()}>{t('dashboards.removeBody')}</ConfirmDialog>}
      {discarding && <ConfirmDialog open onOpenChange={(o) => { if (!o) setDiscarding(false); }} title={t('dialog.unsavedTitle')} confirmLabel={t('dialog.discard')} cancelLabel={t('dialog.keepEditing')} destructive onConfirm={() => { setDiscarding(false); setEditState(null); setLive(''); }}>{t('dialog.unsavedBody')}</ConfirmDialog>}
    </div>
  );
}
