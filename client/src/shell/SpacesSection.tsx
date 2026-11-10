import { useQuery } from '@tanstack/react-query';
import { FolderKanban, LayoutGrid, Plus, SquareKanban } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NavLink, matchPath, useLocation } from 'react-router-dom';
import { api, unwrap } from '../api/client';
import { Button, Skeleton, Tooltip, TreeNav, type TreeNode } from '../components';
import { t } from '../i18n';
import { CreateSpaceDialog } from '../pages/spaces/CreateSpaceDialog';
import { SpaceIcon } from '../pages/spaces/shared';
import styles from './Shell.module.css';

const SIDEBAR_SPACES = 15;

/**
 * Spaces heading, the user's spaces, and More spaces (NV-02, shell.md 4.2). Stars and recent
 * spaces arrive with FE-6; until then the first spaces A to Z are listed. Boards join with FE-7.
 */
export function SpacesSection({ collapsed, isAdmin, expanded, onExpandedChange }: {
  collapsed: boolean; isAdmin: boolean; expanded: string[]; onExpandedChange: (ids: string[]) => void;
}) {
  const { pathname } = useLocation();
  const [creating, setCreating] = useState(false);
  const spaces = useQuery({
    queryKey: ['spaces', 'sidebar'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: SIDEBAR_SPACES, sort: 'name', dir: 'asc' } } })),
    staleTime: 60_000,
  });
  const nodes: TreeNode[] = useMemo(
    () => [...(spaces.data?.items ?? [])].sort((a, b) => Number(b.starred) - Number(a.starred) || a.name.localeCompare(b.name)).map((s) => ({ id: s.key, label: s.name, to: `/spaces/${s.key}`, starred: s.starred, icon: <SpaceIcon icon={s.icon} />,
      children: s.boards.length ? s.boards.map((b) => ({ id: `board:${b.id}`, label: b.name, to: `/spaces/${s.key}/boards/${b.id}`, icon: <SquareKanban size={16} aria-hidden="true" /> })) : undefined })),
    [spaces.data],
  );
  const boardMatch = matchPath('/spaces/:key/boards/:id/*', pathname);
  const selected = boardMatch ? `board:${boardMatch.params.id}` : matchPath('/spaces/:key/*', pathname)?.params.key;
  const moreLabel = t('sidebar.moreSpaces');
  const moreLink = (
    <NavLink to="/spaces" end className={styles.navItem} aria-label={collapsed ? moreLabel : undefined}>
      <LayoutGrid size={20} aria-hidden="true" className={styles.navIcon} />
      {!collapsed && <span className={styles.navText}>{moreLabel}</span>}
    </NavLink>
  );
  if (collapsed) return <ul className={styles.navList}><li><Tooltip content={moreLabel} side="right">{moreLink}</Tooltip></li></ul>;
  return (
    <>
      <div className={styles.sectionHeading}>
        <FolderKanban size={20} aria-hidden="true" className={styles.navIcon} />
        <span className={styles.sectionHeadingText}>{t('sidebar.spaces')}</span>
        {isAdmin && (
          <Button variant="icon" size="compact" label={t('sidebar.createSpace')} icon={<Plus size={16} aria-hidden="true" />} onClick={() => setCreating(true)} />
        )}
      </div>
      {spaces.isPending && <div aria-busy="true"><Skeleton height="var(--size-control-default)" /><Skeleton height="var(--size-control-default)" /><Skeleton height="var(--size-control-default)" /></div>}
      {spaces.isError && (
        <p className={styles.sectionNote}>
          {t('sidebar.spacesError')} <button type="button" className={styles.linkButton} onClick={() => void spaces.refetch()}>{t('common.retry')}</button>
        </p>
      )}
      {spaces.isSuccess && nodes.length === 0 && <p className={styles.sectionNote}>{t('sidebar.noSpaces')}</p>}
      {nodes.length > 0 && (
        <TreeNav aria-label={t('sidebar.spacesTree')} nodes={nodes} selectedId={selected} expandedIds={new Set([...expanded, ...(boardMatch ? [boardMatch.params.key ?? ''] : [])])} onExpandedChange={(ids) => onExpandedChange([...ids])} />
      )}
      <ul className={styles.navList}><li>{moreLink}</li></ul>
      {creating && <CreateSpaceDialog onClose={() => setCreating(false)} />}
    </>
  );
}
