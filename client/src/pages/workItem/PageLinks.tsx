import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DropdownMenu, Skeleton, TextField, useToast } from '../../components';
import { t } from '../../i18n';
import type { WorkItem } from './data';
import styles from './workItem.module.css';

type PageLink = ApiSchemas['PageLinkDto'];
const URL_PATTERN = /^https?:\/\/\S+$/i;

/** Linked pages (IN-03): web addresses on the work item. http and https only. */
export function PageLinks({ item, adding, onAddingChange }: { item: WorkItem; adding: boolean; onAddingChange: (v: boolean) => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const edit = item.permissions.edit && !item.archived;
  const list = useQuery({ queryKey: ['page-links', item.key], queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/page-links', { params: { path: { key: item.key } } })), retry: false });
  const [editing, setEditing] = useState<PageLink | null>(null);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const items = list.data?.items ?? [];
  if (list.isPending || (items.length === 0 && !adding && !editing)) return null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['page-links', item.key] });
  const open = (l: PageLink | null) => { setEditing(l); setUrl(l?.url ?? ''); setTitle(l?.rawTitle ?? ''); setError(undefined); onAddingChange(l === null); };
  const close = () => { setEditing(null); onAddingChange(false); setError(undefined); };
  const save = async () => {
    if (!URL_PATTERN.test(url.trim())) { setError(t('links.pageInvalid')); return; }
    setBusy(true);
    try {
      const body = { url: url.trim(), title: title.trim() || null };
      if (editing) await unwrap(api.PATCH('/api/v1/page-links/{id}', { params: { path: { id: editing.id } }, body }));
      else await unwrap(api.POST('/api/v1/work-items/{key}/page-links', { params: { path: { key: item.key } }, body }));
      refresh();
      close();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'LINK_EXISTS' ? t('links.pageExists') : e instanceof ApiError && e.fieldError('url') ? t('links.pageInvalid') : t('links.pageFailed'));
    } finally { setBusy(false); }
  };
  const remove = (l: PageLink) => {
    unwrap(api.DELETE('/api/v1/page-links/{id}', { params: { path: { id: l.id } } })).then(() => { refresh(); toast.show({ type: 'success', message: t('links.pageRemoved') }); }).catch(() => toast.show({ type: 'error', message: t('links.pageFailed') }));
  };
  return (
    <section className={styles.section} aria-labelledby="item-pagelinks">
      <h2 id="item-pagelinks" className={styles.sectionTitle}>{t('links.pagesHeading')}</h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {items.map((l) => (
          <li key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
            <ExternalLink size={16} aria-hidden="true" />
            <a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a>
            <span className={styles.small} style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.url}</span>
            {edit && <DropdownMenu align="end" items={[{ id: 'edit', label: t('links.pageEdit'), onSelect: () => open(l) }, { id: 'remove', label: t('links.pageRemove'), destructive: true, onSelect: () => remove(l) }]} trigger={<Button variant="icon" size="compact" label={t('links.pageRowMenu', { title: l.title })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />}
          </li>
        ))}
      </ul>
      {(adding || editing) && edit && (
        <form style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }} noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <TextField label={t('links.pageUrl')} required value={url} error={error} autoFocus onValueChange={(v) => { setUrl(v); setError(undefined); }} />
          <TextField label={t('links.pageTitle')} value={title} maxLength={200} onValueChange={setTitle} />
          <div style={{ display: 'flex', gap: 8, paddingTop: 24 }}>
            <Button type="submit" variant="primary" loading={busy}>{t(editing ? 'links.pageSave' : 'links.pageAdd')}</Button>
            <Button variant="subtle" onClick={close}>{t('links.pageCancel')}</Button>
          </div>
        </form>
      )}
      {list.isError && <Skeleton />}
    </section>
  );
}
