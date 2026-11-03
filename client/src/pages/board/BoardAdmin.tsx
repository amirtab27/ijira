import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DatePicker, Modal, RadioGroup, Select, TextArea, TextField, Toggle, useToast } from '../../components';
import { t } from '../../i18n';
import { todayDateOnly } from '../../lib/format';
import { WorkTypeTile } from '../spaces/shared';
import { boardUrl, type Board } from './data';
import styles from './board.module.css';

const filterError = (e: unknown): string | undefined => (e instanceof ApiError && e.code === 'INVALID_FILTER' ? e.fieldErrors[0]?.message : undefined);

/** Create board (board-admin.md section 1). Both types, now that Scrum exists (P-03). */
export function CreateBoardDialog({ spaceKey, spaceName, onClose }: { spaceKey: string; spaceName: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [type, setType] = useState<'kanban' | 'scrum'>('kanban');
  const [name, setName] = useState(t('boardAdmin.defaultName', { type: t('boardAdmin.typeKanban') }));
  const [nameEdited, setNameEdited] = useState(false);
  const [scope, setScope] = useState<'all' | 'filter'>('all');
  const [filter, setFilter] = useState('');
  const [errors, setErrors] = useState<{ name?: string; filter?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setFailure(null);
    const found: typeof errors = {};
    if (!name.trim()) found.name = t('boardAdmin.nameRequired');
    else if (name.trim().length > 60) found.name = t('boardAdmin.nameLength');
    if (scope === 'filter' && !filter.trim()) found.filter = t('boardAdmin.nameRequired');
    setErrors(found);
    if (found.name || found.filter) return;
    setSubmitting(true);
    try {
      const created = await unwrap(api.POST('/api/v1/spaces/{spaceKey}/boards', {
        params: { path: { spaceKey } }, body: { type, name: name.trim(), filterQuery: scope === 'filter' ? filter.trim() : null },
      }));
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      toast.show({ type: 'success', message: t('boardAdmin.created', { name: created.name }) });
      onClose();
      navigate(boardUrl(spaceKey, created.id));
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'BOARD_NAME_TAKEN') setErrors({ name: t('boardAdmin.nameTaken') });
      else if (filterError(e)) setErrors({ filter: filterError(e) });
      else setFailure(t('boardAdmin.createFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t('boardAdmin.createBoard')} submitting={submitting} error={failure} onSubmit={() => void submit()} dirty={nameEdited || Boolean(filter)}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('boardAdmin.create')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div>
          <div className={styles.groupLabel} id="board-type-label">{t('boardAdmin.boardType')} *</div>
          <RadioGroup
            aria-labelledby="board-type-label" value={type}
            onValueChange={(v) => { setType(v as typeof type); if (!nameEdited) setName(t('boardAdmin.defaultName', { type: t(v === 'scrum' ? 'boardAdmin.typeScrum' : 'boardAdmin.typeKanban') })); }}
            options={[{ value: 'kanban', label: t('boardAdmin.typeKanban') }, { value: 'scrum', label: t('boardAdmin.typeScrum') }]}
          />
        </div>
        <TextField label={t('boardAdmin.name')} required value={name} error={errors.name} maxLength={60} onValueChange={(v) => { setName(v); setNameEdited(true); setErrors((x) => ({ ...x, name: undefined })); }} />
        <ScopeFields spaceName={spaceName} scope={scope} onScope={setScope} filter={filter} onFilter={setFilter} error={errors.filter} />
      </form>
    </Modal>
  );
}

function ScopeFields({ spaceName, scope, onScope, filter, onFilter, error }: { spaceName: string; scope: 'all' | 'filter'; onScope: (s: 'all' | 'filter') => void; filter: string; onFilter: (f: string) => void; error?: string }) {
  return (
    <>
      <div>
        <div className={styles.groupLabel} id="board-scope-label">{t('boardAdmin.workItems')} *</div>
        <RadioGroup
          aria-labelledby="board-scope-label" value={scope} onValueChange={(v) => onScope(v as typeof scope)}
          options={[{ value: 'all', label: t('boardAdmin.allItems', { space: spaceName }) }, { value: 'filter', label: t('boardAdmin.filteredItems') }]}
        />
      </div>
      {scope === 'filter' && <TextArea label={t('boardAdmin.filter')} required rows={3} value={filter} onValueChange={onFilter} error={error} helper={t('boardAdmin.filterHelp')} style={{ fontFamily: 'var(--font-family-code)' }} />}
    </>
  );
}

const isAllFilter = (q: string, key: string) => !q || q.replace(/\s+/g, ' ').trim().toLowerCase() === `space = ${key.toLowerCase()} order by rank asc`;

/** Board settings (board-admin.md section 2). Scrum-specific settings follow with FE-11. */
export function BoardSettingsDialog({ board, spaceName, onClose, onConfigure }: { board: Board; spaceName: string; onClose: () => void; onConfigure: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(board.name);
  const [scope, setScope] = useState<'all' | 'filter'>(isAllFilter(board.filterQuery, board.spaceKey) ? 'all' : 'filter');
  const [filter, setFilter] = useState(isAllFilter(board.filterQuery, board.spaceKey) ? '' : board.filterQuery);
  const [backlog, setBacklog] = useState(board.kanbanBacklog);
  const [days, setDays] = useState(String(board.doneHideDays));
  const [errors, setErrors] = useState<{ name?: string; filter?: string; days?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const kanban = board.type === 'kanban';
  const submit = async () => {
    setFailure(null);
    const d = Number(days);
    const found: typeof errors = {};
    if (!name.trim()) found.name = t('boardAdmin.nameRequired');
    if (kanban && (!Number.isInteger(d) || d < 1 || d > 365)) found.days = t('boardAdmin.hideInvalid');
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    try {
      await unwrap(api.PATCH('/api/v1/boards/{id}', {
        params: { path: { id: board.id } },
        body: {
          name: name.trim(), filterQuery: scope === 'filter' ? filter.trim() : `space = ${board.spaceKey} ORDER BY Rank ASC`,
          ...(kanban ? { kanbanBacklog: backlog, doneHideDays: d } : {}),
        },
      }));
      void queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      toast.show({ type: 'success', message: t('boardAdmin.settingsSaved') });
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'BOARD_NAME_TAKEN') setErrors({ name: t('boardAdmin.nameTaken') });
      else if (filterError(e)) setErrors({ filter: filterError(e) });
      else if (e instanceof ApiError && e.code === 'BACKLOG_NEEDS_TWO_COLUMNS') setFailure(e.message);
      else setFailure(t('boardAdmin.settingsFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t('boardAdmin.settingsTitle')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <h3 className={styles.groupLabel}>{t('boardAdmin.general')}</h3>
        <TextField label={t('boardAdmin.name')} required value={name} error={errors.name} maxLength={60} onValueChange={(v) => { setName(v); setErrors((x) => ({ ...x, name: undefined })); }} />
        <ScopeFields spaceName={spaceName} scope={scope} onScope={setScope} filter={filter} onFilter={setFilter} error={errors.filter} />
        <p className={styles.meta}>{t('boardAdmin.columnsSentence')}</p>
        <div><Button onClick={() => { onClose(); onConfigure(); }}>{t('boardAdmin.configureColumns')}</Button></div>
        {kanban && (
          <>
            <div>
              <Toggle label={t('boardAdmin.backlogToggle')} checked={backlog} onCheckedChange={setBacklog} />
              <p className={styles.meta}>{t('boardAdmin.backlogHelp', { column: board.columns[0]?.name ?? t('boardAdmin.backlogHelpGeneric') })}</p>
            </div>
            <h3 className={styles.groupLabel}>{t('boardAdmin.completed')}</h3>
            <TextField label={t('boardAdmin.hideAfter')} inputMode="numeric" value={days} error={errors.days} helper={t('boardAdmin.hideHelp')} onValueChange={(v) => { setDays(v); setErrors((x) => ({ ...x, days: undefined })); }} trailing={<span className={styles.meta} style={{ paddingRight: 8 }}>{t('boardAdmin.days')}</span>} />
          </>
        )}
      </form>
    </Modal>
  );
}

export function DeleteBoardDialog({ board, spaceName, lastBoard, onClose }: { board: Board; spaceName: string; lastBoard: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [blocked, setBlocked] = useState<'last' | 'sprint' | null>(lastBoard ? 'last' : null);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    setFailure(null);
    try {
      await unwrap(api.DELETE('/api/v1/boards/{id}', { params: { path: { id: board.id } } }));
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      queryClient.removeQueries({ queryKey: ['board', board.id] });
      toast.show({ type: 'success', message: t('boardAdmin.deleted', { name: board.name }) });
      onClose();
      navigate(`/spaces/${board.spaceKey}`, { replace: true });
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'LAST_BOARD') setBlocked('last');
      else if (e instanceof ApiError && e.code === 'BOARD_HAS_ACTIVE_SPRINT') setBlocked('sprint');
      else setFailure(t('boardAdmin.deleteFailed'));
    }
  };
  if (blocked) {
    return (
      <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('boardAdmin.cantDelete', { name: board.name })} footer={<Button variant="primary" onClick={onClose}>{t('common.close')}</Button>}>
        {t(blocked === 'last' ? 'boardAdmin.lastBoard' : 'boardAdmin.activeSprint')}
      </Modal>
    );
  }
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('boardAdmin.deleteTitle', { name: board.name })} submitting={submitting} error={failure}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={submitting} onClick={() => void run()}>{t('common.delete')}</Button></>}
    >
      {t('boardAdmin.deleteBody', { space: spaceName })}
    </Modal>
  );
}

/** Release (release.md section 1): every item in the last column gets the version (KB-06). */
export function ReleaseDialog({ board, onClose }: { board: Board; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const preview = useQuery({ queryKey: ['board', board.id, 'release-preview'], queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/release-preview', { params: { path: { id: board.id } } })), retry: false });
  const versions = useQuery({ queryKey: ['space', board.spaceKey, 'versions'], queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/versions', { params: { path: { key: board.spaceKey } } })), retry: false });
  const [mode, setMode] = useState<'new' | 'existing'>('new');
  const today = todayDateOnly(new Date());
  const [name, setName] = useState(`${board.name} ${today}`);
  const [date, setDate] = useState<string | null>(today);
  const [existing, setExisting] = useState<{ value: string; label: string } | null>(null);
  const [description, setDescription] = useState('');
  const [showItems, setShowItems] = useState(false);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const p = preview.data;
  const unreleased = (versions.data?.items ?? []).filter((v) => v.status === 'unreleased').map((v) => ({ value: String(v.id), label: v.name }));
  const submit = async () => {
    setFailure(null);
    if (mode === 'new' && !name.trim()) { setError(t('boardAdmin.nameRequired')); return; }
    if (mode === 'existing' && !existing) { setError(t('boardAdmin.nameRequired')); return; }
    setSubmitting(true);
    try {
      const result = await unwrap(api.POST('/api/v1/boards/{id}/release', {
        params: { path: { id: board.id } },
        body: mode === 'new' ? { name: name.trim(), releaseDate: date ?? undefined, description: description.trim() || undefined } : { versionId: Number(existing?.value), description: description.trim() || undefined },
      }));
      void queryClient.invalidateQueries({ queryKey: ['board', board.id] });
      void queryClient.invalidateQueries({ queryKey: ['space', board.spaceKey] });
      toast.show({ type: 'success', message: <Link to={`${boardUrl(board.spaceKey, board.id)}/releases`}>{t('boardAdmin.released', { version: result.versionName, count: result.released })}</Link> });
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'NAME_TAKEN') setError(t('boardAdmin.versionTaken'));
      else setFailure(t('boardAdmin.releaseFailed'));
    }
  };
  const column = p?.columnName ?? board.columns[board.columns.length - 1]?.name ?? '';
  if (p && p.count === 0) {
    return <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t('boardAdmin.releaseTitle')} footer={<Button variant="primary" onClick={onClose}>{t('common.close')}</Button>}>{t('boardAdmin.releaseNothing', { column })}</Modal>;
  }
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t('boardAdmin.releaseTitle')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} disabled={!p} onClick={() => void submit()}>{t('boardAdmin.releaseButton')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {p && <p>{t('boardAdmin.releaseSentence', { count: p.count, column })}</p>}
        <RadioGroup aria-label={t('boardAdmin.releaseTitle')} value={mode} onValueChange={(v) => { setMode(v as typeof mode); setError(undefined); }} options={[{ value: 'new', label: t('boardAdmin.newVersion') }, { value: 'existing', label: t('boardAdmin.existingVersion') }]} />
        {mode === 'new' ? (
          <>
            <TextField label={t('boardAdmin.versionName')} required value={name} error={error} onValueChange={(v) => { setName(v); setError(undefined); }} />
            <DatePicker label={t('boardAdmin.releaseDate')} value={date} onChange={setDate} />
          </>
        ) : (
          <Select label={t('boardAdmin.versionsSelect')} required options={unreleased} value={existing} onChange={setExisting} error={error} />
        )}
        <TextArea label={t('boardAdmin.description')} value={description} onValueChange={setDescription} rows={2} />
        {p && (
          <div>
            <Button variant="subtle" size="compact" aria-expanded={showItems} onClick={() => setShowItems((s) => !s)}>{t(showItems ? 'boardAdmin.hideItems' : 'boardAdmin.showItems')}</Button>
            {showItems && (
              <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                {p.items.slice(0, 50).map((i) => <li key={i.key} style={{ display: 'flex', gap: 8, alignItems: 'center' }}><WorkTypeTile icon={i.workType.icon as never} color={i.workType.color as never} label={i.workType.name} />{i.key} {i.summary}</li>)}
                {p.count > 50 && <li>{t('boardAdmin.andMore', { count: p.count - 50 })}</li>}
              </ul>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
