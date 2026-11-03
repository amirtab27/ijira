import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import { NavLink, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api, unwrap } from '../../../api/client';
import { usePageTitle } from '../../../app/session';
import { Breadcrumbs, Select, Skeleton } from '../../../components';
import { t, type StringKey } from '../../../i18n';
import { PageState, pageStateFor } from '../../../shell/PageState';
import type { Space } from '../shared';
import styles from '../spaces.module.css';
import { ComponentsPage } from './ComponentsPage';
import { DetailsPage } from './DetailsPage';
import { FieldsPage } from './FieldsPage';
import { PeoplePage } from './PeoplePage';
import { PermissionsPage } from './PermissionsPage';
import { PrioritiesPage } from './PrioritiesPage';
import { SummaryPage } from './SummaryPage';
import { WorkflowsPage } from './WorkflowsPage';
import { VersionsPage } from './VersionsPage';
import { WorkTypesPage } from './WorkTypesPage';

export interface SettingsPageProps {
  space: Space;
}

/**
 * Pages in nav order (space-settings.md section 1). Workflows joins with FE-4; Notifications,
 * Automation and Development tools are never built (P-02), so their routes are not-found.
 */
const PAGES: Array<{ id: string; label: StringKey; Component: (props: SettingsPageProps) => JSX.Element }> = [
  { id: 'details', label: 'spaceSettings.pageDetails', Component: DetailsPage },
  { id: 'summary', label: 'spaceSettings.pageSummary', Component: SummaryPage },
  { id: 'work-types', label: 'spaceSettings.pageWorkTypes', Component: WorkTypesPage },
  { id: 'workflows', label: 'spaceSettings.pageWorkflows', Component: WorkflowsPage },
  { id: 'fields', label: 'spaceSettings.pageFields', Component: FieldsPage },
  { id: 'priorities', label: 'spaceSettings.pagePriorities', Component: PrioritiesPage },
  { id: 'people', label: 'spaceSettings.pagePeople', Component: PeoplePage },
  { id: 'permissions', label: 'spaceSettings.pagePermissions', Component: PermissionsPage },
  { id: 'versions', label: 'spaceSettings.pageVersions', Component: VersionsPage },
  { id: 'components', label: 'spaceSettings.pageComponents', Component: ComponentsPage },
];

export function spaceQueryKey(key: string) {
  return ['spaces', 'one', key] as const;
}

/** /spaces/KEY/settings/{page}: holders of Administer space, and site admins (U-SET). */
export function SpaceSettings() {
  const { key = '', page } = useParams();
  const navigate = useNavigate();
  const space = useQuery({
    queryKey: spaceQueryKey(key),
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}', { params: { path: { key } } })),
    retry: false,
  });
  const current = PAGES.find((p) => p.id === page);
  usePageTitle(current && space.data ? t('spaceSettings.titleSuffix', { page: t(current.label), space: space.data.name }) : t('spaceSettings.heading'));

  if (!page) return <Navigate to={`/spaces/${key}/settings/details`} replace />;
  if (space.isPending) {
    return <div className={styles.settingsPage} aria-busy="true"><Skeleton width="240px" height="var(--space-300)" /><Skeleton /><Skeleton /></div>;
  }
  if (space.error) return <PageState kind={pageStateFor(space.error)} onRetry={() => void space.refetch()} />;
  if (!current) return <PageState kind="notFound" />;
  if (!space.data.canAdminister) return <PageState kind="denied" />;

  const { Component } = current;
  const options = PAGES.map((p) => ({ value: p.id, label: t(p.label) }));
  return (
    <div className={styles.settingsLayout}>
      <nav className={styles.settingsNav} aria-label={t('spaceSettings.nav')}>
        <NavLink to={`/spaces/${key}`} end className={styles.navLink}>
          <ChevronLeft size={16} aria-hidden="true" />{t('spaceSettings.backToSpace')}
        </NavLink>
        <div className={styles.navHeading}>{t('spaceSettings.heading')}</div>
        {PAGES.map((p) => (
          <NavLink key={p.id} to={`/spaces/${key}/settings/${p.id}`} className={styles.navLink}>{t(p.label)}</NavLink>
        ))}
      </nav>
      <div className={styles.settingsPage}>
        <div className={styles.navSelect}>
          <Select
            hideLabel label={t('spaceSettings.pageSelect')} options={options}
            value={options.find((o) => o.value === current.id) ?? null}
            onChange={(o) => o && navigate(`/spaces/${key}/settings/${o.value}`)}
          />
        </div>
        <Breadcrumbs
          items={[
            { label: t('spaceSettings.crumbSpaces'), to: '/spaces' },
            { label: space.data.name, to: `/spaces/${key}` },
            { label: t('spaceSettings.crumbSettings') },
          ]}
        />
        <h1 tabIndex={-1} className={styles.title}>{t(current.label)}</h1>
        <Component space={space.data} />
      </div>
    </div>
  );
}
