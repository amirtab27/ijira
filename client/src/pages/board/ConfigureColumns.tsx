import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMe } from '../../app/session';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DropdownMenu, InlineEdit, MessageBanner, Modal, RadioGroup, Skeleton, Tag, TextField } from '../../components';
import { t } from '../../i18n';
import { StatusLozenge, type StatusCategory } from '../workflows/shared';
import { AddColumnDialog, createColumn } from './ColumnEdit';
import type { Board } from './data';
import styles from './board.module.css';

type Status = { id: number; name: string; category: ApiSchemas['StatusCategory']; isFinal: boolean; itemCount: number };
interface Col { key: string; id?: number; name: string; statusIds: number[]; min: string; max: string; newCategory?: StatusCategory }

const toCols = (b: Board): Col[] => b.columns.map((c) => ({ key: `c${c.id}`, id: c.id, name: c.name, statusIds: c.statuses.map((s) => s.id), min: c.minItems?.toString() ?? '', max: c.maxItems?.toString() ?? '' }));
const num = (v: string): number | null => (v.trim() === '' ? null : Number(v));

/** Configure columns (configure-columns.md). Simplified applies each change; Advanced applies on Publish (WF-08). */
export function ConfigureColumns({ boardId, onClose }: { boardId: number; onClose: () => void }) {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['board', boardId], queryFn: () => unwrap(api.GET('/api/v1/boards/{id}', { params: { path: { id: boardId } } })), retry: false });
  const board = query.data;
  const [mode, setMode] = useState<'simplified' | 'advanced'>('simplified');
  const [cols, setCols] = useState<Col[]>([]);
  const [dirty, setDirty] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [announce, setAnnounce] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ApiSchemas['ColumnWarningDto'][]>([]);
  const [deleteWarnings, setDeleteWarnings] = useState<ApiSchemas['ColumnWarningDto'][] | null>(null);

  useEffect(() => { if (board) { setMode(board.columnMode); setCols(toCols(board)); setDirty(false); } }, [board]);
  if (query.isError) return <Modal open onOpenChange={(o) => { if (!o) onClose(); }} title={t('boardAdmin.colTitle')} footer={<Button onClick={onClose}>{t('boardAdmin.close')}</Button>}><MessageBanner type="error">{t('boardAdmin.colLoadFailed')}</MessageBanner></Modal>;
  if (!board) return <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="large" title={t('boardAdmin.colTitle')} footer={<Button onClick={onClose}>{t('boardAdmin.close')}</Button>}><Skeleton height="200px" /></Modal>;

  const all = new Map<number, Status>();
  board.columns.forEach((c) => c.statuses.forEach((s) => all.set(s.id, s)));
  board.hiddenStatuses.forEach((s) => all.set(s.id, s));
  const placed = new Set(cols.flatMap((c) => c.statusIds));
  const hidden = [...all.values()].filter((s) => !placed.has(s.id));
  const hiddenItems = hidden.reduce((n, s) => n + s.itemCount, 0);

  const save = async (next: Col[]) => {
    setSaving(true);
    setFailure(null);
    try {
      const saved = await unwrap(api.PUT('/api/v1/boards/{id}/columns', {
        params: { path: { id: boardId } },
        body: { expectedUpdatedAt: board.updatedAt, columns: next.map((c) => ({ id: c.id, name: c.name.trim() || ' ', statusIds: c.statusIds, minItems: num(c.min), maxItems: num(c.max), ...(c.newCategory ? { createStatus: { category: c.newCategory } } : {}) })) },
      }));
      queryClient.setQueryData(['board', boardId], saved);
      setWarnings(saved.warnings ?? []);
      void queryClient.invalidateQueries({ queryKey: ['board', boardId, 'data'] });
      setDirty(false);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.code === 'BOARD_CHANGED') setBanner(t('boardAdmin.colChanged'));
      else setFailure(e instanceof ApiError && e.code === 'COLUMN_HOLDS_SEVERAL_STATUSES' ? e.message : t('boardAdmin.colSaveFailed'));
      void query.refetch();
      return false;
    } finally {
      setSaving(false);
    }
  };
  const layoutOf = (list: Col[]) => list.map((c) => ({ id: c.id, name: c.name.trim() || ' ', statusIds: c.statusIds, minItems: num(c.min), maxItems: num(c.max) }));
  const preview = (list: Col[]) => unwrap(api.POST('/api/v1/boards/{id}/columns/preview', { params: { path: { id: boardId } }, body: { columns: layoutOf(list) } })).then((r) => r.warnings);
  // Advanced mode applies on Publish, so its warnings come from the server's preview as the layout changes.
  useEffect(() => {
    if (mode !== 'advanced' || !dirty) return undefined;
    let current = true;
    preview(cols).then((w) => { if (current) setWarnings(w); }).catch(() => {});
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cols, mode, dirty]);
  const change = (next: Col[]) => {
    const invalid = next.some((c) => c.max.trim() !== '' && c.min.trim() !== '' && Number(c.max) < Number(c.min));
    setCols(next);
    setDirty(true);
    if (mode === 'simplified' && !invalid) void save(next);
  };
  const update = (key: string, patch: Partial<Col>) => change(cols.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  const moveStatus = (statusId: number, to: string | 'hidden') => {
    const target = cols.find((c) => c.key === to);
    if (to !== 'hidden' && mode === 'simplified' && target && target.statusIds.length > 0) { setFailure(t('boardAdmin.simplifiedOne')); return; }
    const status = all.get(statusId);
    change(cols.map((c) => ({ ...c, statusIds: c.key === to ? [...c.statusIds.filter((x) => x !== statusId), statusId] : c.statusIds.filter((x) => x !== statusId) })));
    setAnnounce(t('boardAdmin.statusMoved', { status: status?.name ?? '', column: to === 'hidden' ? t('boardAdmin.hidden') : cols.find((c) => c.key === to)?.name ?? '' }));
  };
  const reorder = (index: number, delta: number) => {
    const next = [...cols];
    const [c] = next.splice(index, 1);
    next.splice(index + delta, 0, c);
    change(next);
  };
  const remove = (key: string) => change(cols.filter((c) => c.key !== key));
  const itemsIn = (c: Col) => c.statusIds.reduce((n, id) => n + (all.get(id)?.itemCount ?? 0), 0);
  const requestRemove = (key: string) => {
    const c = cols.find((x) => x.key === key);
    if (c && c.statusIds.length > 0) {
      setDeleteWarnings(null);
      setDeleting(key);
      preview(cols.filter((x) => x.key !== key)).then(setDeleteWarnings).catch(() => setDeleteWarnings([]));
    } else remove(key);
  };
  const [adding, setAdding] = useState(false);
  const addColumn = async (name: string, category: StatusCategory): Promise<string | true> => {
    if (mode === 'advanced') {
      // Advanced mode applies on Publish; a new status is created with the column then.
      setCols([...cols, { key: `n${Date.now()}`, name, statusIds: [], min: '', max: '', newCategory: category }]);
      setDirty(true);
      return true;
    }
    const result = await createColumn(boardId, board.updatedAt, cols.map((c) => ({ id: c.id, name: c.name.trim() || ' ', statusIds: c.statusIds, minItems: num(c.min), maxItems: num(c.max) })), name, category);
    if (result === true) { await query.refetch(); return true; }
    return result === 'taken' ? t('boardAdmin.statusNameTaken') : t('boardAdmin.columnSaveFailed');
  };

  const switchMode = async (next: 'simplified' | 'advanced') => {
    if (next === 'simplified') {
      const multi = cols.find((c) => c.statusIds.length > 1);
      if (multi) { setFailure(t('boardAdmin.holdsSeveral', { column: multi.name, count: multi.statusIds.length })); return; }
    }
    try {
      const saved = await unwrap(api.PATCH('/api/v1/boards/{id}', { params: { path: { id: boardId } }, body: { columnMode: next } }));
      void saved;
      setMode(next);
      setFailure(null);
      void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
    } catch {
      setFailure(t('boardAdmin.colSaveFailed'));
    }
  };
  const close = () => { if (dirty && mode === 'advanced') setConfirmDiscard(true); else onClose(); };
  const publish = async () => { if (await save(cols)) onClose(); };
  const maxError = (c: Col) => (c.max.trim() !== '' && c.min.trim() !== '' && Number(c.max) < Number(c.min) ? t('boardAdmin.maxBelowMin') : undefined);
  const publishBlocked = cols.some((c) => maxError(c));

  return (
    <>
      <Modal
        open onOpenChange={(o) => { if (!o) close(); }} size="large" title={t('boardAdmin.colTitle')} submitting={saving} error={failure}
        footer={mode === 'advanced'
          ? <><Button variant="subtle" onClick={close}>{t('common.cancel')}</Button><Button variant="primary" loading={saving} disabled={!dirty || publishBlocked} onClick={() => void publish()}>{t('boardAdmin.publish')}</Button></>
          : <Button variant="primary" onClick={onClose}>{t('boardAdmin.close')}</Button>}
      >
        <div className={styles.form}>
          {banner && <MessageBanner type="warning" action={<Button size="compact" onClick={() => { setBanner(null); void query.refetch(); }}>{t('boardAdmin.reload')}</Button>}>{banner}</MessageBanner>}
          <RadioGroup
            aria-label={t('boardAdmin.colTitle')} value={mode} onValueChange={(v) => void switchMode(v as typeof mode)}
            options={[{ value: 'simplified', label: t('boardAdmin.modeSimplified') }, { value: 'advanced', label: t('boardAdmin.modeAdvanced') }]}
          />
          {mode === 'advanced' && <MessageBanner type="information">{t('boardAdmin.advancedBanner')}</MessageBanner>}
          <p className={styles.meta}>{t('boardAdmin.lastNote')}</p>
          <WarningList warnings={warnings} />
          <div role="status" className="sr-only">{announce}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            {cols.map((c, i) => {
              const isLast = i === cols.length - 1;
              const last = isLast ? c.statusIds.map((id) => all.get(id)).filter((s): s is Status => Boolean(s)) : [];
              return (
                <section key={c.key} aria-label={t('boardAdmin.columnLabel', { n: i + 1 })} style={{ width: 220, flex: 'none', background: 'var(--color-surface-sunken)', borderRadius: 'var(--radius-container)', padding: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <InlineEdit label={t('boardAdmin.columnName')} value={c.name} validate={(v) => (v.trim() ? undefined : t('boardAdmin.nameRequired'))} onSave={async (v) => update(c.key, { name: v.trim() })} />
                    </div>
                    {isLast && <Tag>{t('boardAdmin.complete')}</Tag>}
                    <DropdownMenu
                      align="end"
                      items={[
                        { id: 'left', label: t('boardAdmin.moveLeft'), disabled: i === 0, onSelect: () => reorder(i, -1) },
                        { id: 'right', label: t('boardAdmin.moveRight'), disabled: isLast, onSelect: () => reorder(i, 1) },
                        ...(cols.length > 1 ? [{ id: 'delete', label: t('boardAdmin.deleteColumn'), destructive: true, onSelect: () => requestRemove(c.key) }] : []),
                      ]}
                      trigger={<Button variant="icon" size="compact" label={`${c.name}: ${t('boardAdmin.menu')}`} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <TextField label={t('boardAdmin.limitMin')} inputMode="numeric" value={c.min} onValueChange={(v) => update(c.key, { min: v })} />
                    <TextField label={t('boardAdmin.limitMax')} inputMode="numeric" value={c.max} onValueChange={(v) => update(c.key, { max: v })} error={maxError(c)} />
                  </div>
                  {c.statusIds.length === 0 && <p className={styles.meta}>{hidden.length === 0 ? <>{t('boardAdmin.noHidden')} <Link to={`/spaces/${board.spaceKey}/settings/workflows`}>{t('boardAdmin.workflowsLink')}</Link></> : null}</p>}
                  {c.statusIds.map((id) => all.get(id)).filter((s): s is Status => Boolean(s)).map((s) => (
                    <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <StatusLozenge name={s.name} category={s.category} />
                      <span className={styles.meta}>{s.itemCount}</span>
                      {s.isFinal && <Tag>{t('boardAdmin.finalTag')}</Tag>}
                      <span style={{ flex: 1 }} />
                      <MoveMenu status={s} cols={cols} from={c.key} onMove={moveStatus} />
                    </div>
                  ))}
                </section>
              );
            })}
            <Button className="no-shrink" onClick={() => setAdding(true)}>{t('boardAdmin.addColumn')}</Button>
          </div>
          <section aria-label={t('boardAdmin.hiddenHeading')}>
            <h3 className={styles.groupLabel}>{hiddenItems > 0 ? t('boardAdmin.hiddenHeadingCount', { count: hiddenItems }) : t('boardAdmin.hiddenHeading')}</h3>
            <p className={styles.meta}>{t('boardAdmin.hiddenSentence')}</p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {hidden.map((s) => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <StatusLozenge name={s.name} category={s.category} /><span className={styles.meta}>{s.itemCount}</span>
                  <MoveMenu status={s} cols={cols} from="hidden" onMove={moveStatus} />
                </div>
              ))}
            </div>
          </section>
        </div>
      </Modal>
      {deleting && (() => {
        const c = cols.find((x) => x.key === deleting);
        return (
          <Modal open onOpenChange={(o) => { if (!o) setDeleting(null); }} size="small" title={t('boardAdmin.deleteColumnTitle', { name: c?.name ?? '' })}
            footer={<><Button variant="subtle" onClick={() => setDeleting(null)}>{t('common.cancel')}</Button><Button variant="danger" onClick={() => { remove(deleting); setDeleting(null); }}>{t('boardAdmin.deleteColumnConfirm')}</Button></>}>
            {deleteWarnings === null ? <Skeleton height="40px" /> : <><p>{t('boardAdmin.deleteColumnEmpty')}</p><WarningList warnings={deleteWarnings} /></>}
          </Modal>
        );
      })()}
      {adding && <AddColumnDialog onClose={() => setAdding(false)} onAdd={addColumn} />}
      {confirmDiscard && (
        <Modal open onOpenChange={(o) => { if (!o) setConfirmDiscard(false); }} size="small" title={t('boardAdmin.discardTitle')}
          footer={<><Button variant="subtle" onClick={() => setConfirmDiscard(false)}>{t('dialog.keepEditing')}</Button><Button variant="primary" onClick={onClose}>{t('dialog.discard')}</Button></>}>
          {t('dialog.unsavedBody')}
        </Modal>
      )}
    </>
  );
}

export function WarningList({ warnings }: { warnings: ApiSchemas['ColumnWarningDto'][] }) {
  if (warnings.length === 0) return null;
  return <MessageBanner type="warning"><ul style={{ margin: 0, paddingLeft: 16 }}>{warnings.map((w, i) => <li key={`${w.code}:${i}`}>{w.message}</li>)}</ul></MessageBanner>;
}

function MoveMenu({ status, cols, from, onMove }: { status: Status; cols: Col[]; from: string; onMove: (id: number, to: string) => void }) {
  return (
    <DropdownMenu
      align="end"
      items={[
        ...cols.filter((c) => c.key !== from).map((c) => ({ id: c.key, label: c.name, onSelect: () => onMove(status.id, c.key) })),
        ...(from !== 'hidden' ? [{ id: 'hidden', label: t('boardAdmin.hidden'), onSelect: () => onMove(status.id, 'hidden') }] : []),
      ]}
      trigger={<Button variant="icon" size="compact" label={t('boardAdmin.moveStatus', { status: status.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
    />
  );
}
