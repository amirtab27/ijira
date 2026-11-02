import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Button, Checkbox, ConfirmDialog, DropdownMenu, MessageBanner, Modal, Select, Skeleton, TextField, useToast } from '../../../components';
import { t } from '../../../i18n';
import styles from '../spaces.module.css';
import { isCode, LoadFailed } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type Permission = ApiSchemas['SpacePermission'];
type Role = ApiSchemas['RoleDto'];

const PERMISSION_NAMES: Record<Permission, string> = {
  browse_space: 'Browse space', create_items: 'Create work items', edit_items: 'Edit work items', assign_items: 'Assign work items',
  transition_items: 'Transition work items', delete_items: 'Delete work items', manage_own_comments: 'Manage own comments',
  log_work: 'Log work', edit_all_worklogs: 'Edit all work logs', manage_sprints: 'Manage sprints', administer_space: 'Administer space',
};

/** Permissions (space-settings.md section 9): a matrix of permission by role. */
export function PermissionsPage({ space }: SettingsPageProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const scheme = useQuery({
    queryKey: ['space', space.key, 'permissions'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/permissions', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const [draft, setDraft] = useState<Record<string, Set<number>> | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<Role | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  useEffect(() => setDraft(null), [scheme.data]);

  if (scheme.isPending) return <Skeleton height="200px" />;
  if (scheme.isError) return <LoadFailed onRetry={() => void scheme.refetch()} />;
  const data = scheme.data;
  const base: Record<string, Set<number>> = Object.fromEntries(data.grants.map((g) => [g.permission, new Set(g.roleIds)]));
  const grants = draft ?? base;
  const adminRole = data.roles.find((r) => r.name === 'Administrator');
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['space', space.key] });

  const toggle = (permission: Permission, roleId: number, on: boolean) => {
    const next = Object.fromEntries(Object.entries(grants).map(([k, v]) => [k, new Set(v)]));
    const set = next[permission] ?? new Set<number>();
    if (on) set.add(roleId); else set.delete(roleId);
    next[permission] = set;
    setDraft(next);
  };
  const resetDefaults = () => {
    const defaults = data.defaults;
    const next: Record<string, Set<number>> = {};
    for (const p of data.permissions) {
      const names = defaults[p] ?? [];
      next[p] = new Set(data.roles.filter((r) => names.includes(r.name)).map((r) => r.id));
    }
    setDraft(next);
  };
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await unwrap(api.PUT('/api/v1/spaces/{key}/permissions', {
        params: { path: { key: space.key } },
        body: { grants: data.permissions.map((p) => ({ permission: p, roleIds: [...(grants[p] ?? [])] })) },
      }));
      refresh();
      toast.show({ type: 'success', message: t('spaceSettings.permissionsSaved') });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {failed && <MessageBanner type="error">{t('spaceSettings.saveFailed')}</MessageBanner>}
      <div className={styles.footerRow}><Button onClick={() => setAdding(true)}>{t('spaceSettings.addRole')}</Button></div>
      <div className={styles.matrixWrap}>
        <table className={styles.matrix} aria-label={t('spaceSettings.permissionsMatrix')}>
          <thead>
            <tr>
              <th scope="col">{t('spaceSettings.permission')}</th>
              {data.roles.map((r) => (
                <th scope="col" key={r.id}>
                  {r.name}
                  {!r.isDefault && (
                    <DropdownMenu
                      align="end"
                      items={[
                        { id: 'rename', label: t('spaceSettings.rename'), onSelect: () => setRenaming(r) },
                        { id: 'delete', label: t('spaceSettings.delete'), destructive: true, onSelect: () => setDeleting(r) },
                      ]}
                      trigger={<Button variant="icon" size="compact" label={t('spaceSettings.roleMenu', { name: r.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
                    />
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.permissions.map((p) => (
              <tr key={p}>
                <th scope="row">{PERMISSION_NAMES[p]}</th>
                {data.roles.map((r) => {
                  const locked = p === 'administer_space' && r.id === adminRole?.id;
                  return (
                    <td key={r.id}>
                      <Checkbox
                        checked={locked || (grants[p]?.has(r.id) ?? false)} disabled={locked}
                        aria-label={t('spaceSettings.permissionFor', { permission: PERMISSION_NAMES[p], role: r.name })}
                        onCheckedChange={(v) => toggle(p, r.id, v === true)}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.helper}>{t('spaceSettings.laterRelease')}</p>
      <div className={styles.footerRow}>
        <Button variant="primary" loading={saving} disabled={!draft} onClick={() => void save()}>{t('spaceSettings.save')}</Button>
        <Button variant="subtle" disabled={!draft || saving} onClick={() => setDraft(null)}>{t('spaceSettings.cancel')}</Button>
        <Button variant="subtle" disabled={saving} onClick={resetDefaults}>{t('spaceSettings.resetDefaults')}</Button>
      </div>
      {adding && <RoleNameDialog spaceKey={space.key} role={null} onClose={() => setAdding(false)} onDone={refresh} />}
      {renaming && <RoleNameDialog spaceKey={space.key} role={renaming} onClose={() => setRenaming(null)} onDone={refresh} />}
      {deleting && <DeleteRoleDialog spaceKey={space.key} role={deleting} others={data.roles.filter((r) => r.id !== deleting.id)} onClose={() => setDeleting(null)} onDone={refresh} />}
    </>
  );
}

function RoleNameDialog({ spaceKey, role, onClose, onDone }: { spaceKey: string; role: Role | null; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(role?.name ?? '');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    if (!name.trim()) { setError(t('spaceSettings.nameRequired')); return; }
    setSubmitting(true);
    setFailure(null);
    try {
      if (role) await unwrap(api.PATCH('/api/v1/spaces/{key}/roles/{id}', { params: { path: { key: spaceKey, id: role.id } }, body: { name: name.trim() } }));
      else await unwrap(api.POST('/api/v1/spaces/{key}/roles', { params: { path: { key: spaceKey } }, body: { name: name.trim() } }));
      onDone();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (isCode(e, 'NAME_TAKEN')) setError(t('spaceSettings.nameTaken'));
      else setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(role ? 'spaceSettings.rename' : 'spaceSettings.addRole')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('spaceSettings.roleName')} required placeholder={t('spaceSettings.roleNamePlaceholder')} value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={60} />
      </form>
    </Modal>
  );
}

function DeleteRoleDialog({ spaceKey, role, others, onClose, onDone }: { spaceKey: string; role: Role; others: Role[]; onClose: () => void; onDone: () => void }) {
  const [target, setTarget] = useState<{ value: string; label: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const needsMove = role.memberCount > 0;
  const run = async () => {
    setSubmitting(true);
    setFailure(null);
    try {
      await unwrap(api.DELETE('/api/v1/spaces/{key}/roles/{id}', { params: { path: { key: spaceKey, id: role.id }, query: target ? { moveMembersTo: Number(target.value) } : {} } }));
      onDone();
      onClose();
    } catch {
      setSubmitting(false);
      setFailure(t('spaceSettings.saveFailed'));
    }
  };
  if (!needsMove) {
    return (
      <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.deleteRoleTitle', { name: role.name })} confirmLabel={t('spaceSettings.delete')} destructive submitting={submitting} error={failure} onConfirm={() => void run()} />
    );
  }
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('spaceSettings.deleteRoleTitle', { name: role.name })} submitting={submitting} error={failure}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={submitting} disabled={!target} onClick={() => void run()}>{t('spaceSettings.delete')}</Button></>}
    >
      <Select label={t('spaceSettings.moveMembers', { count: role.memberCount })} required options={others.map((r) => ({ value: String(r.id), label: r.name }))} value={target} onChange={setTarget} />
    </Modal>
  );
}
