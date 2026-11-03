import { useQuery } from '@tanstack/react-query';
import { Link, Navigate, useParams } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { usePageTitle } from '../../app/session';
import { Skeleton } from '../../components';
import { t } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { SpaceIcon } from './shared';
import styles from './spaces.module.css';

/**
 * /spaces/KEY: where a space row leads until its boards exist (FE-7). Shows the space and, for
 * those who can administer it, the way into its settings.
 */
export function SpaceHome() {
  const { key = '' } = useParams();
  const space = useQuery({
    queryKey: ['spaces', 'one', key],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}', { params: { path: { key } } })),
    retry: false,
  });
  usePageTitle(space.data?.name ?? t('spaces.page'));
  if (space.isPending) return <div className={styles.page}><Skeleton width="240px" height="var(--space-300)" /></div>;
  if (space.error) return <PageState kind={pageStateFor(space.error)} onRetry={() => void space.refetch()} />;
  const s = space.data;
  if (s.boards.length > 0) return <Navigate to={`/spaces/${s.key}/boards/${s.boards[0].id}`} replace />;
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}><span className={styles.nameCell}><SpaceIcon icon={s.icon} size={24} />{s.name}</span></h1>
        {s.canAdminister && <Link to={`/spaces/${s.key}/settings/details`}>{t('spaces.settings')}</Link>}
      </div>
      {s.description && <p className={styles.sentence}>{s.description}</p>}
      <h2 className={styles.sectionTitle}>{t('spaces.homeBoards')}</h2>
      <p className={styles.sentence}>{t('spaces.noBoards')}</p>
    </div>
  );
}
