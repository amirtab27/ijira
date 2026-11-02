import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, unwrap } from '../../../api/client';
import { Skeleton } from '../../../components';
import { t } from '../../../i18n';
import { formatDate } from '../../../lib/format';
import { PriorityGlyph, WorkTypeTile } from '../shared';
import styles from '../spaces.module.css';
import { LoadFailed } from './common';
import type { SettingsPageProps } from './SpaceSettings';

/** Summary (space-settings.md section 3): a read-only overview. */
export function SummaryPage({ space }: SettingsPageProps) {
  const base = `/spaces/${space.key}/settings`;
  const summary = useQuery({
    queryKey: ['space', space.key, 'summary'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/settings-summary', { params: { path: { key: space.key } } })),
    retry: false,
  });
  if (summary.isPending) return <div aria-busy="true"><Skeleton height="120px" /></div>;
  if (summary.isError) return <LoadFailed onRetry={() => void summary.refetch()} />;
  const s = summary.data;
  const card = (title: string, to: string, body: React.ReactNode) => (
    <section className={styles.card} aria-label={title}>
      <Link to={to} className={styles.cardTitle}>{title}</Link>
      {body}
    </section>
  );
  return (
    <div className={styles.cards}>
      {card(t('spaceSettings.summaryWorkTypes'), `${base}/work-types`, (
        <ul className={styles.cardList}>
          {s.workTypes.map((w) => (
            <li key={w.id} className={styles.cardRow}>
              <WorkTypeTile icon={w.icon as never} color={w.color as never} label={w.name} />
              <span>{w.name}</span>
              <span className={styles.helper}>{w.workflowName}</span>
            </li>
          ))}
        </ul>
      ))}
      {card(t('spaceSettings.summaryFields'), `${base}/fields`, (
        <ul className={styles.cardList}>
          {s.workTypes.map((w) => <li key={w.id}>{w.name}: {t('spaceSettings.fieldCount', { count: w.fieldCount })}</li>)}
        </ul>
      ))}
      {card(t('spaceSettings.summaryPriorities'), `${base}/priorities`, (
        <ul className={styles.cardList}>{s.priorities.map((p) => <li key={p.id} className={styles.cardRow}><PriorityGlyph icon={p.icon} label={p.name} /><span>{p.name}</span></li>)}</ul>
      ))}
      {card(t('spaceSettings.summaryRoles'), `${base}/people`, (
        <ul className={styles.cardList}>{s.roles.map((r) => <li key={r.id}>{r.name}: {t('spaceSettings.memberCount', { count: r.memberCount })}</li>)}</ul>
      ))}
      {card(t('spaceSettings.summaryPermissions'), `${base}/permissions`, <span className={styles.helper}>{t('spaceSettings.viewPermissions')}</span>)}
      {card(t('spaceSettings.summaryVersions'), `${base}/versions`, (
        <ul className={styles.cardList}>
          <li>{t('spaceSettings.unreleased', { count: s.unreleasedVersionCount })}</li>
          {s.nextReleaseDate && <li>{t('spaceSettings.nextRelease', { date: formatDate(s.nextReleaseDate, { withYear: true }) })}</li>}
        </ul>
      ))}
      {card(t('spaceSettings.summaryComponents'), `${base}/components`, <span>{t('spaceSettings.componentCount', { count: s.componentCount })}</span>)}
    </div>
  );
}
