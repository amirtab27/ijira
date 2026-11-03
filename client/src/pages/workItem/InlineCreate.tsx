import { useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api, ApiError, unwrap } from '../../api/client';
import { Button, TextField, useToast } from '../../components';
import { t } from '../../i18n';
import { useCreateDialog } from './CreateDialog';
import { useSpaceMeta, type WorkItem } from './data';
import styles from './workItem.module.css';

/** Inline create (WI-06): Summary alone is enough; otherwise the full dialog opens with the text kept. */
export function InlineCreate({ spaceKey, workTypeId, parentKey, onCreated }: { spaceKey: string; workTypeId?: number; parentKey?: string; onCreated?: (item: WorkItem) => void }) {
  const [editing, setEditing] = useState(false);
  const [summary, setSummary] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const toast = useToast();
  const dialog = useCreateDialog();
  const meta = useSpaceMeta(editing ? spaceKey : undefined);
  const type = meta.workTypes.find((w) => w.id === workTypeId) ?? meta.workTypes.find((w) => w.name === 'Task') ?? meta.workTypes[0];

  const create = async () => {
    if (!summary.trim() || busy || !type) return;
    setBusy(true);
    setError(undefined);
    try {
      const created = await unwrap(api.POST('/api/v1/spaces/{spaceKey}/work-items', { params: { path: { spaceKey } }, body: { workTypeId: type.id, summary: summary.trim(), parentKey } }));
      setSummary('');
      void queryClient.invalidateQueries({ queryKey: ['children'] });
      void queryClient.invalidateQueries({ queryKey: ['item'] });
      onCreated?.(created);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'REQUIRED_FIELD_MISSING') {
        toast.show({ type: 'information', message: t('createItem.needsMore') });
        dialog.open({ spaceKey, parentKey, workTypeId: type.id, summary });
        setEditing(false);
        setSummary('');
      } else setError(t('createItem.inlineFailed'));
    } finally {
      setBusy(false);
    }
  };
  if (!editing) {
    return <Button variant="subtle" size="compact" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setEditing(true)}>{t('createItem.inlineCreate')}</Button>;
  }
  return (
    <div className={styles.inlineCreate}>
      <TextField
        hideLabel label={t('createItem.inlineSummaryLabel')} placeholder={t('createItem.inlinePlaceholder')} value={summary} onValueChange={setSummary} error={error} autoFocus maxLength={255}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); void create(); }
          if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); setSummary(''); }
        }}
      />
    </div>
  );
}
