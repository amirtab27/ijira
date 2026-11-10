import { Plus, Settings } from 'lucide-react';
import { useCreateDialog } from '../pages/workItem/CreateDialog';
import { Link, useNavigate } from 'react-router-dom';
import { useProductName, useSignOut, type Me } from '../app/session';
import { SearchField } from './SearchField';
import { NotificationBell } from './NotificationBell';
import { Avatar, Button, DropdownMenu, Skeleton, useToast } from '../components';
import { t } from '../i18n';
import styles from './Shell.module.css';

const avatarUser = (me: Me) => ({ id: String(me.id), name: me.displayName, avatarUrl: me.avatarUrl, initials: me.initials });

/**
 * Logo and name, then the profile menu (NV-01). Search, Create, the bell and the settings
 * gear join with FE-8, FE-5, FE-6 and FE-2 (shell.md section 2); until then they are absent.
 */
export function TopBar({ me }: { me: Me | undefined }) {
  const productName = useProductName();
  const signOut = useSignOut();
  const toast = useToast();
  const navigate = useNavigate();
  const create = useCreateDialog();
  return (
    <header className={styles.topBar}>
      <Link to="/for-you" className={styles.home} aria-label={t('shell.home', { productName })}>
        <img src="/integra-logo.png" alt="" width={56} height={24} className={styles.logo} />
        <span className={styles.productName}>{productName}</span>
      </Link>
      {me && <SearchField />}
      <div className={styles.spacer} />
      {me && <Button variant="primary" size="compact" icon={<Plus size={16} aria-hidden="true" />} onClick={() => create.open()}>{t('topBar.create')}</Button>}
      {me && <NotificationBell />}
      {me?.siteRole === 'admin' && (
        <DropdownMenu
          align="end"
          items={[
            { id: 'users', label: t('settingsMenu.users'), onSelect: () => navigate('/settings/users') },
            { id: 'spaces', label: t('settingsMenu.spaces'), onSelect: () => navigate('/settings/spaces') },
            { id: 'statuses', label: t('settingsMenu.statuses'), onSelect: () => navigate('/settings/statuses') },
            { id: 'custom-fields', label: t('settingsMenu.customFields'), onSelect: () => navigate('/settings/custom-fields') },
            { id: 'workflows', label: t('settingsMenu.workflows'), onSelect: () => navigate('/settings/workflows') },
            { id: 'groups', label: t('settingsMenu.groups'), onSelect: () => navigate('/settings/groups') },
            { id: 'time', label: t('settingsMenu.timeTracking'), onSelect: () => navigate('/settings/time-tracking') },
          ]}
          trigger={<Button variant="icon" label={t('settingsMenu.label')} icon={<Settings size={20} aria-hidden="true" />} />}
        />
      )}
      {me ? (
        <DropdownMenu
          align="end"
          header={
            <div className={styles.profileHeader}>
              <Avatar user={avatarUser(me)} size="medium" showTooltip={false} />
              <div className={styles.profileText}>
                <div className={styles.profileName}>{me.displayName}</div>
                <div className={styles.profileEmail}>{me.email}</div>
              </div>
            </div>
          }
          items={[
            { id: 'profile', label: t('shell.profile'), onSelect: () => navigate('/profile') },
            { id: 'timesheet', label: t('settingsMenu.timesheet'), onSelect: () => navigate('/timesheet') },
            { id: 'divider', type: 'divider' },
            {
              id: 'signOut',
              label: t('shell.signOut'),
              onSelect: () => {
                signOut().catch(() => toast.show({ type: 'error', message: t('shell.signOutFailed') }));
              },
            },
          ]}
          trigger={
            <button type="button" className={styles.profileButton} aria-label={t('shell.profileMenu')}>
              <Avatar user={avatarUser(me)} size="medium" showTooltip={false} />
            </button>
          }
        />
      ) : (
        <Skeleton width="var(--size-avatar-medium)" height="var(--size-avatar-medium)" round />
      )}
    </header>
  );
}
