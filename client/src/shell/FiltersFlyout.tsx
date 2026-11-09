import { useQuery } from '@tanstack/react-query';
import { ListFilter } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, unwrap } from '../api/client';
import { Button, Popover, Skeleton, Tooltip } from '../components';
import { t } from '../i18n';
import styles from './Shell.module.css';

/** The sidebar's Filters flyout (shell.md 4.3): the user's starred filters, and a link to all of them. */
export function FiltersFlyout({ collapsed }: { collapsed: boolean }) {
  const [open, setOpen] = useState(false);
  const list = useQuery({ queryKey: ['filters', 'flyout'], enabled: open, queryFn: () => unwrap(api.GET('/api/v1/filters', { params: { query: { tab: 'starred', limit: 8 } } })), retry: false });
  const label = t('sidebar.filters');
  const trigger = collapsed
    ? <Button variant="icon" size="compact" label={label} aria-haspopup="dialog" aria-expanded={open} icon={<ListFilter size={20} aria-hidden="true" />} />
    : (
      <button type="button" className={styles.navItem} aria-haspopup="dialog" aria-expanded={open}>
        <ListFilter size={20} aria-hidden="true" className={styles.navIcon} />
        <span className={styles.navText}>{label}</span>
      </button>
    );
  return (
    <Popover open={open} onOpenChange={setOpen} aria-label={label} trigger={collapsed ? <Tooltip content={label} side="right">{trigger}</Tooltip> : trigger}>
      <div style={{ minWidth: 260, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {list.isPending && <Skeleton height="32px" />}
        {list.isError && <p className={styles.sectionNote}>{t('sidebar.filtersFailed')} <button type="button" className={styles.linkButton} onClick={() => void list.refetch()}>{t('common.retry')}</button></p>}
        {list.isSuccess && list.data.items.length === 0 && <p className={styles.sectionNote}>{t('sidebar.filtersEmpty')}</p>}
        {list.data?.items.map((f) => <Link key={f.id} to={`/search?filter=${f.id}`} onClick={() => setOpen(false)}>{f.name}</Link>)}
        <Link to="/filters" onClick={() => setOpen(false)}>{t('sidebar.viewAllFilters')}</Link>
      </div>
    </Popover>
  );
}
