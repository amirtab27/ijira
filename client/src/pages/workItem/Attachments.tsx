import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Paperclip, X } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { api, unwrap } from '../../api/client';
import { Avatar, Button, ConfirmDialog, Modal, Skeleton, useToast } from '../../components';
import { t } from '../../i18n';
import { formatDate } from '../../lib/format';
import { toAvatarUser } from '../spaces/shared';
import type { WorkItem } from './data';
import styles from './workItem.module.css';

const MAX_BYTES = 10 * 1024 * 1024;
const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);

/** Uploads one file per request (BE-5). */
async function upload(key: string, file: File): Promise<void> {
  const body = new FormData();
  body.append('file', file);
  const res = await fetch(`/api/v1/work-items/${key}/attachments`, { method: 'POST', body, credentials: 'same-origin' });
  if (!res.ok) throw new Error(String(res.status));
}

export function useAttachments(key: string) {
  return useQuery({ queryKey: ['attachments', key], queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/attachments', { params: { path: { key } } })), retry: false });
}

/** The Attach button and hidden file input, for the action row. */
export function AttachButton({ item }: { item: WorkItem }) {
  const input = useRef<HTMLInputElement>(null);
  const { send } = useUploads(item.key);
  return (
    <>
      <Button size="compact" icon={<Paperclip size={16} aria-hidden="true" />} onClick={() => input.current?.click()}>{t('attachments.attach')}</Button>
      <input ref={input} type="file" multiple hidden aria-hidden="true" tabIndex={-1} data-testid="attach-input" onChange={(e) => { void send([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </>
  );
}

function useUploads(key: string) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const send = async (files: File[]) => {
    for (const file of files) {
      if (file.size > MAX_BYTES) { toast.show({ type: 'error', message: t('attachments.tooLarge', { file: file.name }) }); continue; }
      try {
        await upload(key, file);
        await queryClient.invalidateQueries({ queryKey: ['attachments', key] });
      } catch {
        toast.show({ type: 'error', message: t('attachments.uploadFailed', { file: file.name }) });
      }
    }
  };
  return { send };
}

/** Attachments (U-WIV section 4): absent until one exists; a drop target for the whole section. */
export function Attachments({ item }: { item: WorkItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const list = useAttachments(item.key);
  const { send } = useUploads(item.key);
  const [over, setOver] = useState(false);
  const [deleting, setDeleting] = useState<{ id: number; filename: string } | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const items = list.data?.items ?? [];
  const canEdit = item.permissions.edit && !item.archived;
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); if (canEdit) void send([...e.dataTransfer.files]); };
  if (list.isPending) return null;
  if (items.length === 0) return null;
  return (
    <section className={styles.section} aria-labelledby="item-attachments" onDragOver={(e) => { if (canEdit) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={onDrop}
      style={over ? { outline: '2px dashed var(--color-brand-primary)', outlineOffset: 4 } : undefined}>
      <h2 id="item-attachments" className={styles.sectionTitle}>{t('attachments.count', { count: items.length })}</h2>
      {over && <p className={styles.small}>{t('attachments.dropHere')}</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 160px)', gap: 12 }}>
        {items.map((a) => (
          <li key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, position: 'relative' }}>
            <a href={a.isImage ? `${a.contentUrl}?inline=true` : a.contentUrl} onClick={a.isImage ? (e) => { e.preventDefault(); setPreview(a.id); } : undefined} aria-label={a.isImage ? t('attachments.preview', { name: a.filename }) : t('attachments.open', { name: a.filename })} style={{ display: 'block', height: 96, background: 'var(--color-surface-sunken)', borderRadius: 'var(--radius-container)', overflow: 'hidden' }}>
              {a.isImage ? <img src={`${a.contentUrl}?inline=true`} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center' }}><FileText size={32} aria-hidden="true" /></span>}
            </a>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={a.filename}>{a.filename}</span>
            <span className={styles.small}>{size(a.sizeBytes)} · {formatDate(a.createdAt)}</span>
            <span className={styles.small} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>{a.uploadedBy && <Avatar user={toAvatarUser(a.uploadedBy)} size="small" showTooltip={false} />}{a.uploadedBy?.displayName}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <a href={a.contentUrl} download aria-label={t('attachments.download', { name: a.filename })}>{t('attachments.download', { name: '' }).trim()}</a>
              {a.canDelete && <Button variant="icon" size="compact" label={t('attachments.delete', { name: a.filename })} icon={<X size={16} aria-hidden="true" />} onClick={() => setDeleting({ id: a.id, filename: a.filename })} />}
            </div>
          </li>
        ))}
      </ul>
      {deleting && (
        <ConfirmDialog
          open onOpenChange={(o) => { if (!o) setDeleting(null); }} title={t('attachments.deleteTitle', { name: deleting.filename })} confirmLabel={t('attachments.delete', { name: '' }).trim()} destructive
          onConfirm={() => {
            unwrap(api.DELETE('/api/v1/attachments/{id}', { params: { path: { id: deleting.id } } }))
              .then(() => { void queryClient.invalidateQueries({ queryKey: ['attachments', item.key] }); toast.show({ type: 'success', message: t('attachments.deleted') }); })
              .catch(() => toast.show({ type: 'error', message: t('attachments.deleteFailed') })).finally(() => setDeleting(null));
          }}
        >{t('attachments.deleteBody')}</ConfirmDialog>
      )}
      {preview !== null && (() => {
        const images = items.filter((x) => x.isImage);
        const index = Math.max(0, images.findIndex((x) => x.id === preview));
        const current = images[index];
        if (!current) return null;
        const go = (d: number) => setPreview(images[(index + d + images.length) % images.length].id);
        return (
          <Modal open onOpenChange={(o) => { if (!o) setPreview(null); }} size="large" title={current.filename}
            footer={<><Button disabled={images.length < 2} onClick={() => go(-1)}>{t('attachments.previous')}</Button><Button disabled={images.length < 2} onClick={() => go(1)}>{t('attachments.next')}</Button><Button variant="primary" onClick={() => setPreview(null)}>{t('attachments.closePreview')}</Button></>}>
            <div tabIndex={0} onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } }}>
              <img src={`${current.contentUrl}?inline=true`} alt={current.filename} style={{ maxWidth: '100%', maxHeight: '60vh', display: 'block', margin: '0 auto' }} />
            </div>
          </Modal>
        );
      })()}
      {list.isError && <Skeleton />}
    </section>
  );
}
