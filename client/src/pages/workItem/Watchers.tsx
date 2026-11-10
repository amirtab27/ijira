import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, X } from 'lucide-react';
import { useState } from 'react';
import { api, unwrap } from '../../api/client';
import { useMe } from '../../app/session';
import { Avatar, Button, Popover, Skeleton, useToast } from '../../components';
import { t } from '../../i18n';
import { toAvatarUser } from '../spaces/shared';
import { itemKey, type WorkItem } from './data';
import { PersonField } from './fields';
import styles from './workItem.module.css';

/** Watchers (header): the count opens a list, with Watch / Stop watching and, for editors, Add watcher. */
export function Watchers({ item }: { item: WorkItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const me = useMe().data;
  const [open, setOpen] = useState(false);
  const list = useQuery({ queryKey: ['watchers', item.key], enabled: open, queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/watchers', { params: { path: { key: item.key } } })), retry: false });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['watchers', item.key] }); void queryClient.invalidateQueries({ queryKey: itemKey(item.key) }); };
  const fail = () => toast.show({ type: 'error', message: t('watch.failed') });
  const watching = list.data?.watching ?? item.watching;
  const toggle = () => {
    const req = watching
      ? api.DELETE('/api/v1/work-items/{key}/watchers/{userId}', { params: { path: { key: item.key, userId: me?.id ?? 0 } } })
      : api.POST('/api/v1/work-items/{key}/watchers', { params: { path: { key: item.key } }, body: {} });
    unwrap(req).then(refresh).catch(fail);
  };
  const edit = item.permissions.edit && !item.archived;
  return (
    <Popover
      open={open} onOpenChange={setOpen} align="end" aria-label={t('watch.title')}
      trigger={<Button variant="subtle" size="compact" icon={<Eye size={16} aria-hidden="true" />} aria-label={`${t('watch.title')}: ${item.watcherCount}`}>{item.watcherCount}</Button>}
    >
      <div className={styles.form} style={{ minWidth: 280 }}>
        <Button onClick={toggle}>{t(watching ? 'watch.stopWatching' : 'watch.startWatching')}</Button>
        {list.isPending ? <Skeleton height="40px" /> : (list.data?.items ?? []).length === 0 ? <p className={styles.small}>{t('watch.none')}</p> : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {(list.data?.items ?? []).map((u) => (
              <li key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 32 }}>
                <Avatar user={toAvatarUser(u)} size="small" showTooltip={false} />
                <span style={{ flex: 1 }}>{u.displayName}</span>
                {edit && u.id !== me?.id && <Button variant="icon" size="compact" label={t('watch.remove', { name: u.displayName })} icon={<X size={16} aria-hidden="true" />} onClick={() => { unwrap(api.DELETE('/api/v1/work-items/{key}/watchers/{userId}', { params: { path: { key: item.key, userId: u.id } } })).then(refresh).catch(fail); }} />}
              </li>
            ))}
          </ul>
        )}
        {edit && (
          <PersonField label={t('watch.addWatcher')} spaceKey={item.spaceKey} value={null}
            onChange={(u) => { if (u) unwrap(api.POST('/api/v1/work-items/{key}/watchers', { params: { path: { key: item.key } }, body: { userId: u.id } })).then(refresh).catch(fail); }} />
        )}
      </div>
    </Popover>
  );
}
