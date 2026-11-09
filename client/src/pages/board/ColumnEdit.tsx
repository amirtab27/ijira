import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Plus } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DropdownMenu, Modal, Select, Skeleton, TextField, useToast, type MenuEntry } from '../../components';
import { t } from '../../i18n';
import { categoryText, CATEGORIES, type StatusCategory } from '../workflows/shared';
import type { Board } from './data';

type Layout = Array<{ id?: number; name: string; statusIds: number[]; minItems: number | null; maxItems: number | null }>;

/**
 * Column editing on the board itself (WF-08, kanban-board.md section 3): Simplified mode, board
 * administrators. Every change saves the whole layout, as the API takes it.
 */
export function useColumnEditing(board: Board) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const enabled = board.canConfigure && board.columnMode === 'simplified';
  const [dialog, setDialog] = useState<{ kind: 'rename' | 'delete' | 'add'; id?: number } | null>(null);
  const current: Layout = board.columns.map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((s) => s.id), minItems: c.minItems, maxItems: c.maxItems }));
  const find = (id: number) => board.columns.find((c) => c.id === id);

  const save = async (layout: Layout): Promise<boolean> => {
    try {
      const saved = await unwrap(api.PUT('/api/v1/boards/{id}/columns', { params: { path: { id: board.id } }, body: { expectedUpdatedAt: board.updatedAt, columns: layout } }));
      for (const w of saved.warnings ?? []) toast.show({ type: 'warning', message: w.message });
      await queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      return true;
    } catch (e) {
      toast.show({ type: 'error', message: e instanceof ApiError && e.code === 'BOARD_CHANGED' ? t('boardAdmin.colChanged') : t('boardAdmin.columnSaveFailed') });
      void queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      return false;
    }
  };
  const move = (id: number, delta: number) => {
    const next = [...current];
    const i = next.findIndex((c) => c.id === id);
    const [c] = next.splice(i, 1);
    next.splice(i + delta, 0, c);
    void save(next);
  };
  const itemsIn = (id: number) => (find(id)?.statuses ?? []).reduce((n, s) => n + s.itemCount, 0);

  /** A new column creates a status named after it, in the chosen category, atomically (PO decision). */
  const addColumn = async (name: string, category: StatusCategory): Promise<string | true> => {
    const result = await createColumn(board.id, board.updatedAt, current, name, category);
    if (result === true) {
      await queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      toast.show({ type: 'success', message: t('boardAdmin.columnCreated', { name }) });
    } else if (result === 'other') {
      toast.show({ type: 'error', message: t('boardAdmin.columnSaveFailed') });
      return t('boardAdmin.columnSaveFailed');
    }
    return result === 'taken' ? t('boardAdmin.statusNameTaken') : true;
  };
  const menuFor = (columnId: number): MenuEntry[] => {
    const i = board.columns.findIndex((c) => c.id === columnId);
    return [
      { id: 'rename', label: t('boardAdmin.rename'), onSelect: () => setDialog({ kind: 'rename', id: columnId }) },
      { id: 'left', label: t('boardAdmin.moveLeft'), disabled: i <= 0, onSelect: () => move(columnId, -1) },
      { id: 'right', label: t('boardAdmin.moveRight'), disabled: i === board.columns.length - 1, onSelect: () => move(columnId, 1) },
      ...(board.columns.length > 1 ? [{ id: 'delete', label: t('boardAdmin.deleteColumn'), destructive: true, onSelect: () => setDialog({ kind: 'delete', id: columnId }) }] : []),
    ];
  };
  const menuButton = (columnId: number, name: string): ReactNode => (
    <DropdownMenu align="end" items={menuFor(columnId)} trigger={<Button variant="icon" size="compact" label={t('boardAdmin.columnMenu', { name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
  );
  const addButton: ReactNode = (
    <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => setDialog({ kind: 'add' })}>{t('boardAdmin.addColumn')}</Button>
  );
  const dialogs: ReactNode = (
    <>
      {dialog?.kind === 'rename' && dialog.id !== undefined && <RenameDialog name={find(dialog.id)?.name ?? ''} onClose={() => setDialog(null)} onSave={(name) => save(current.map((c) => (c.id === dialog.id ? { ...c, name } : c)))} />}
      {dialog?.kind === 'delete' && dialog.id !== undefined && (
        <Modal open onOpenChange={(o) => { if (!o) setDialog(null); }} size="small" title={t('boardAdmin.deleteColumnTitle', { name: find(dialog.id)?.name ?? '' })}
          footer={<><Button variant="subtle" onClick={() => setDialog(null)}>{t('common.cancel')}</Button><Button variant="danger" onClick={() => { const id = dialog.id; setDialog(null); void save(current.filter((c) => c.id !== id)); }}>{t('boardAdmin.deleteColumnConfirm')}</Button></>}>
          <DeletePreview boardId={board.id} layout={current.filter((c) => c.id !== dialog.id)} />
        </Modal>
      )}
      {dialog?.kind === 'add' && <AddColumnDialog onClose={() => setDialog(null)} onAdd={addColumn} />}
    </>
  );

  return { enabled, menuButton, addButton, dialogs };
}

/** The server's own warnings for the layout without the column (it never blocks). */
function DeletePreview({ boardId, layout }: { boardId: number; layout: Layout }) {
  const preview = useQuery({ queryKey: ['board', boardId, 'columns-preview', JSON.stringify(layout)], retry: false, queryFn: () => unwrap(api.POST('/api/v1/boards/{id}/columns/preview', { params: { path: { id: boardId } }, body: { columns: layout } })) });
  return (
    <div>
      <p>{t('boardAdmin.deleteColumnEmpty')}</p>
      {preview.isPending ? <Skeleton height="40px" /> : <ul style={{ margin: 0, paddingLeft: 16 }}>{(preview.data?.warnings ?? []).map((w, i) => <li key={`${w.code}:${i}`}>{w.message}</li>)}</ul>}
    </div>
  );
}

function RenameDialog({ name, onClose, onSave }: { name: string; onClose: () => void; onSave: (name: string) => Promise<boolean> }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!value.trim()) { setError(t('boardAdmin.nameRequired')); return; }
    setBusy(true);
    if (await onSave(value.trim())) onClose(); else setBusy(false);
  };
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('boardAdmin.renameTitle')} submitting={busy} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={busy} onClick={() => void submit()}>{t('common.save')}</Button></>}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('boardAdmin.addColumnName')} required value={value} error={error} maxLength={40} autoFocus onValueChange={(v) => { setValue(v); setError(undefined); }} />
      </form>
    </Modal>
  );
}

/** Appends a column with a new status in one call; 'taken' when the status name exists on another column. */
export async function createColumn(boardId: number, updatedAt: string, current: Layout, name: string, category: StatusCategory): Promise<true | 'taken' | 'other'> {
  try {
    await unwrap(api.PUT('/api/v1/boards/{id}/columns', {
      params: { path: { id: boardId } },
      body: { expectedUpdatedAt: updatedAt, columns: [...current, { name, statusIds: [], minItems: null, maxItems: null, createStatus: { category } }] },
    }));
    return true;
  } catch (e) {
    return e instanceof ApiError && e.code === 'STATUS_NAME_TAKEN' ? 'taken' : 'other';
  }
}

export function AddColumnDialog({ onClose, onAdd }: { onClose: () => void; onAdd: (name: string, category: StatusCategory) => Promise<string | true> }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<StatusCategory>('in_progress');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const options = CATEGORIES.map((c) => ({ value: c, label: categoryText(c) }));
  const submit = async () => {
    if (!name.trim()) { setError(t('boardAdmin.nameRequired')); return; }
    setBusy(true);
    const result = await onAdd(name.trim(), category);
    if (result === true) onClose(); else { setBusy(false); setError(result); }
  };
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('boardAdmin.addColumnTitle')} submitting={busy} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={busy} onClick={() => void submit()}>{t('boardAdmin.add')}</Button></>}>
      <form style={{ display: 'flex', flexDirection: 'column', gap: 16 }} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('boardAdmin.addColumnName')} required value={name} error={error} maxLength={40} autoFocus helper={t('boardAdmin.addColumnHelp')} onValueChange={(v) => { setName(v); setError(undefined); }} />
        <Select label={t('boardAdmin.addColumnCategory')} required options={options} value={options.find((o) => o.value === category) ?? null} onChange={(o) => o && setCategory(o.value as StatusCategory)} />
      </form>
    </Modal>
  );
}
