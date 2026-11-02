import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useCallback, useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import {
  Avatar, Button, ConfirmDialog, DropdownMenu, Modal, MultiSelect, Select, Table, TextField, useToast, type SelectOption, type TableColumn,
} from '../../../components';
import { t } from '../../../i18n';
import { useDebounced } from '../../../lib/useDebounced';
import { lookupUsers, toAvatarUser } from '../shared';
import styles from '../spaces.module.css';
import { isCode, LoadFailed, useInvalidateSpace } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type Member = ApiSchemas['MemberDto'];

/** People (space-settings.md section 8). One role per person. */
export function PeoplePage({ space }: SettingsPageProps) {
  const invalidate = useInvalidateSpace(space.key);
  const toast = useToast();
  const [text, setText] = useState('');
  const search = useDebounced(text, 300).trim();
  const [roleFilter, setRoleFilter] = useState<SelectOption | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Member | null>(null);

  const roles = useQuery({
    queryKey: ['space', space.key, 'roles'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/roles', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const members = useInfiniteQuery({
    queryKey: ['space', space.key, 'members', { search, role: roleFilter?.value }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/spaces/{key}/members', {
      params: { path: { key: space.key }, query: { cursor: pageParam, limit: 50, search: search || undefined, roleId: roleFilter ? Number(roleFilter.value) : undefined } },
    })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  const roleOptions = (roles.data?.items ?? []).map((r) => ({ value: String(r.id), label: r.name }));
  const rows = members.data?.pages.flatMap((p) => p.items) ?? [];

  const changeRole = async (m: Member, option: SelectOption | null) => {
    if (!option) return;
    try {
      await unwrap(api.PATCH('/api/v1/spaces/{key}/members/{userId}', { params: { path: { key: space.key, userId: m.user.id } }, body: { roleId: Number(option.value) } }));
      void invalidate('members', 'roles', 'summary');
    } catch (e) {
      toast.show({ type: 'error', message: isCode(e, 'LAST_SPACE_ADMIN') ? t('spaceSettings.lastAdmin') : t('spaceSettings.saveFailed') });
      void invalidate('members');
    }
  };

  const columns: TableColumn<Member>[] = [
    { id: 'person', header: t('spaceSettings.colPerson'), render: (m) => <span className={styles.nameCell}><Avatar user={toAvatarUser(m.user)} size="small" showTooltip={false} />{m.user.displayName}</span> },
    { id: 'email', header: t('spaceSettings.colEmail'), width: '240px', render: (m) => m.email ?? t('spaceSettings.none') },
    {
      id: 'role', header: t('spaceSettings.colRole'), width: '200px',
      render: (m) => (
        <Select
          hideLabel label={t('spaceSettings.roleFor', { name: m.user.displayName })} options={roleOptions}
          value={roleOptions.find((o) => o.value === String(m.roleId)) ?? { value: String(m.roleId), label: m.roleName }}
          onChange={(o) => void changeRole(m, o)}
        />
      ),
    },
    {
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (m) => (
        <DropdownMenu
          align="end" items={[{ id: 'remove', label: t('spaceSettings.remove'), destructive: true, onSelect: () => setRemoving(m) }]}
          trigger={<Button variant="icon" size="compact" label={t('spaceSettings.actionsFor', { name: m.user.displayName })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  if (members.isError) return <LoadFailed onRetry={() => void members.refetch()} />;
  return (
    <>
      <div className={styles.toolbar} style={{ marginTop: 0 }}>
        <TextField variant="search" hideLabel label={t('spaceSettings.searchPeople')} placeholder={t('spaceSettings.searchPeople')} className={styles.search} value={text} onValueChange={setText} />
        <Select hideLabel label={t('spaceSettings.allRoles')} placeholder={t('spaceSettings.allRoles')} className={styles.filter} clearable options={roleOptions} value={roleFilter} onChange={setRoleFilter} />
        <Button variant="primary" onClick={() => setAdding(true)}>{t('spaceSettings.addPeople')}</Button>
      </div>
      <Table aria-label={t('spaceSettings.peopleTable')} columns={columns} rows={rows} getRowId={(m) => String(m.user.id)} getRowLabel={(m) => m.user.displayName} loading={members.isPending} />
      {members.hasNextPage && <Button className={styles.loadMore} loading={members.isFetchingNextPage} onClick={() => void members.fetchNextPage()}>{t('spaces.loadMore')}</Button>}
      {adding && <AddPeopleDialog space={space.key} roles={roleOptions} existing={new Set(rows.map((m) => m.user.id))} onClose={() => setAdding(false)} onDone={() => void invalidate('members', 'roles', 'summary')} />}
      {removing && (
        <RemoveMember space={space.key} spaceName={space.name} member={removing} onClose={() => setRemoving(null)} onDone={() => void invalidate('members', 'roles', 'summary')} />
      )}
    </>
  );
}

function AddPeopleDialog({ space, roles, existing, onClose, onDone }: { space: string; roles: SelectOption[]; existing: Set<number>; onClose: () => void; onDone: () => void }) {
  const [people, setPeople] = useState<SelectOption[]>([]);
  const [role, setRole] = useState<SelectOption | null>(roles.find((r) => r.label === 'Member') ?? roles[0] ?? null);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const loadOptions = useCallback(async (q: string) => (await lookupUsers(q)).filter((u) => !existing.has(u.id)).map((u) => ({ value: String(u.id), label: u.displayName })), [existing]);
  const submit = async () => {
    if (!people.length) return;
    setSubmitting(true);
    setFailure(null);
    try {
      await unwrap(api.POST('/api/v1/spaces/{key}/members', { params: { path: { key: space } }, body: { userIds: people.map((p) => Number(p.value)), roleId: role ? Number(role.value) : undefined } }));
      onDone();
      onClose();
    } catch {
      setSubmitting(false);
      setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.addPeople')} size="large" submitting={submitting} error={failure} dirty={people.length > 0}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} disabled={!people.length} onClick={() => void submit()}>{t('spaceSettings.add')}</Button></>}
    >
      <div className={styles.form}>
        <MultiSelect label={t('spaceSettings.people')} required loadOptions={loadOptions} value={people} onChange={setPeople} />
        <Select label={t('spaceSettings.role')} options={roles} value={role} onChange={setRole} />
      </div>
    </Modal>
  );
}

function RemoveMember({ space, spaceName, member, onClose, onDone }: { space: string; spaceName: string; member: Member; onClose: () => void; onDone: () => void }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/spaces/{key}/members/{userId}', { params: { path: { key: space, userId: member.user.id } } }));
      onDone();
      onClose();
    } catch (e) {
      setSubmitting(false);
      setFailure(isCode(e, 'LAST_SPACE_ADMIN') ? t('spaceSettings.lastAdmin') : t('spaceSettings.saveFailed'));
    }
  };
  return (
    <ConfirmDialog
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.removeMemberTitle', { name: member.user.displayName, space: spaceName })}
      confirmLabel={t('spaceSettings.remove')} destructive submitting={submitting} error={failure} onConfirm={() => void run()}
    >
      {t('spaceSettings.removeMemberBody')}
    </ConfirmDialog>
  );
}
