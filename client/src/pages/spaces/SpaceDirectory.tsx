import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderKanban, MoreHorizontal, SearchX, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import {
  Avatar, Button, DropdownMenu, EmptyState, MessageBanner, Select, Table, TextField, useToast, type TableColumn, type TableSort,
} from '../../components';
import { t } from '../../i18n';
import { useDebounced } from '../../lib/useDebounced';
import { CreateSpaceDialog } from './CreateSpaceDialog';
import { SpaceIcon, toAvatarUser, type Space } from './shared';
import styles from './spaces.module.css';
import { useNavigate } from 'react-router-dom';

const PAGE_SIZE = 25;
const SORTS = ['name', 'key', 'lead'] as const;
type SortKey = (typeof SORTS)[number];

/** /spaces: More spaces (U-DIR). Lists the user's spaces; site admins see all (P-14). */
export function SpaceDirectory() {
  usePageTitle(t('spaces.page'));
  const me = useMe().data;
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('q') ?? '';
  const sort: SortKey = SORTS.find((s) => s === params.get('sort')) ?? 'name';
  const dir = params.get('dir') === 'desc' ? 'desc' : 'asc';
  const [text, setText] = useState(urlSearch);
  const search = useDebounced(text, 300).trim();
  const [creating, setCreating] = useState(false);

  const filterOptions = useQuery({
    queryKey: ['spaces', 'filter-options'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/filter-options')),
    retry: false,
  });
  // An unknown category or lead in the URL is ignored (treated as "All").
  const categories = filterOptions.data?.categories ?? [];
  const leads = filterOptions.data?.leads ?? [];
  const rawCategory = params.get('category') ?? '';
  const rawLead = params.get('lead') ?? '';
  const category = filterOptions.data ? (categories.includes(rawCategory) ? rawCategory : '') : rawCategory;
  const lead = filterOptions.data ? (leads.some((l) => String(l.id) === rawLead) ? rawLead : '') : rawLead;

  const setParam = (changes: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) p.set(k, v); else p.delete(k);
    }
    setParams(p, { replace: true });
  };
  useEffect(() => {
    if (search !== urlSearch) setParam({ q: search || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = useInfiniteQuery({
    queryKey: ['spaces', 'directory', { q: urlSearch, category, lead, sort, dir }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/api/v1/spaces', {
        params: { query: { cursor: pageParam, limit: PAGE_SIZE, search: urlSearch || undefined, category: category || undefined, leadId: lead ? Number(lead) : undefined, sort, dir } },
      })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: (previous) => previous,
    retry: false,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = Boolean(urlSearch || category || lead);
  const isAdmin = me?.siteRole === 'admin';

  const clearFilters = () => {
    setText('');
    setParams(new URLSearchParams(), { replace: true });
  };

  const queryClient = useQueryClient();
  const toggleStar = async (s: Space) => {
    try {
      if (s.starred) await unwrap(api.DELETE('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'space', id: s.id } } }));
      else await unwrap(api.PUT('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'space', id: s.id } } }));
      await queryClient.invalidateQueries({ queryKey: ['spaces'] });
    } catch {
      toast.show({ type: 'error', message: t('spaces.starFailed') });
    }
  };
  const columns: TableColumn<Space>[] = [
    {
      id: 'star', header: t('spaces.colStar'), width: '48px',
      render: (s) => (
        <Button variant="icon" size="compact" aria-pressed={s.starred} label={t(s.starred ? 'spaces.unstarSpace' : 'spaces.starSpace', { name: s.name })}
          icon={<Star size={16} aria-hidden="true" fill={s.starred ? 'currentColor' : 'none'} />} onClick={() => void toggleStar(s)} />
      ),
    },
    {
      id: 'name', header: t('spaces.colName'), sortable: true,
      render: (s) => (
        <span className={styles.nameCell}>
          <SpaceIcon icon={s.icon} />
          <Link to={`/spaces/${s.key}`} className={styles.link}>{s.name}</Link>
        </span>
      ),
    },
    { id: 'key', header: t('spaces.colKey'), width: '96px', sortable: true, render: (s) => s.key },
    {
      id: 'lead', header: t('spaces.colLead'), width: '200px', sortable: true,
      render: (s) => (
        <span className={styles.leadCell}>
          <Avatar user={toAvatarUser(s.lead)} size="small" />
          <span className={styles.leadName}>{s.lead.displayName}</span>
        </span>
      ),
    },
    { id: 'category', header: t('spaces.colCategory'), width: '160px', render: (s) => s.category ?? t('spaces.none') },
    {
      id: 'actions', header: t('spaces.colActions'), width: '48px',
      render: (s) => s.canAdminister ? (
        <DropdownMenu
          align="end"
          items={[{ id: 'settings', label: t('spaces.settings'), onSelect: () => navigate(`/spaces/${s.key}/settings/details`) }]}
          trigger={<Button variant="icon" size="compact" label={t('spaces.menuLabel', { name: s.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ) : null,
    },
  ];

  const everything = !filtered && !query.isPending && !query.isError && rows.length === 0;
  const categoryOptions = categories.map((c) => ({ value: c, label: c }));
  const leadOptions = leads.map((l) => ({ value: String(l.id), label: l.displayName }));
  const sortState: TableSort = { columnId: sort, direction: dir === 'asc' ? 'ascending' : 'descending' };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('spaces.title')}</h1>
        {isAdmin && <Button variant="primary" onClick={() => setCreating(true)}>{t('spaces.create')}</Button>}
      </div>
      {everything ? (
        <EmptyState
          icon={FolderKanban} title={t('spaces.emptyTitle')} description={t(isAdmin ? 'spaces.emptyAdmin' : 'spaces.emptyMember')}
          action={isAdmin ? <Button variant="primary" onClick={() => setCreating(true)}>{t('spaces.create')}</Button> : undefined}
        />
      ) : (
        <>
          <div className={styles.toolbar}>
            <TextField variant="search" hideLabel label={t('spaces.search')} placeholder={t('spaces.search')} className={styles.search} value={text} onValueChange={setText} />
            <Select
              hideLabel label={t('spaces.categoryFilter')} placeholder={t('spaces.allCategories')} className={styles.filter} clearable
              options={categoryOptions} value={categoryOptions.find((o) => o.value === category) ?? null}
              onChange={(o) => setParam({ category: o?.value ?? null })}
            />
            <Select
              hideLabel label={t('spaces.leadFilter')} placeholder={t('spaces.allLeads')} className={styles.filter} clearable
              options={leadOptions} value={leadOptions.find((o) => o.value === lead) ?? null}
              onChange={(o) => setParam({ lead: o?.value ?? null })}
            />
            {filtered && <Button variant="subtle" onClick={clearFilters}>{t('common.clearFilters')}</Button>}
          </div>
          <div role="status" className="sr-only">
            {query.isSuccess ? (rows.length ? t('spaces.count', { count: rows.length }) : t('spaces.countNone')) : ''}
          </div>
          <div className={styles.table} aria-busy={query.isPlaceholderData || undefined}>
            {query.isError ? (
              <MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>
                {t('spaces.loadFailed')}
              </MessageBanner>
            ) : (
              <div className={query.isPlaceholderData ? styles.busy : undefined}>
                <Table
                  aria-label={t('spaces.tableLabel')}
                  columns={columns} rows={rows} getRowId={(s) => String(s.id)} getRowLabel={(s) => s.name}
                  loading={query.isPending} skeletonRows={8}
                  sort={sortState}
                  onSortChange={(next) => setParam({ sort: next.columnId, dir: next.direction === 'ascending' ? 'asc' : 'desc' })}
                  empty={
                    <EmptyState variant="compact" icon={SearchX} title={t('spaces.noMatchesTitle')} description={t('spaces.noMatches')}
                      action={<Button onClick={clearFilters}>{t('common.clearFilters')}</Button>} />
                  }
                />
              </div>
            )}
          </div>
          {query.hasNextPage && (
            <Button
              className={styles.loadMore} loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage().then((r) => { if (r.isError) toast.show({ type: 'error', message: t('spaces.loadMoreFailed') }); })}
            >
              {t('spaces.loadMore')}
            </Button>
          )}
        </>
      )}
      {creating && <CreateSpaceDialog onClose={() => setCreating(false)} />}
    </div>
  );
}
