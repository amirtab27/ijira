import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { ApiError, type ApiSchemas } from '../../api/client';
import { Toggle, useToast } from '../../components';
import { t } from '../../i18n';
import { CustomControl, URL_PATTERN, ValueDisplay, commitsOnBlur, isEmptyValue, validateValue } from '../customFields/values';
import type { WorkItem } from './data';
import { EditableRow, useUpdate } from './WorkItemView';
import styles from './workItem.module.css';

type ItemField = ApiSchemas['ItemCustomFieldDto'];

/** One custom field on the work item (custom-fields.md section 4): click to edit, like the standard rows. */
export function CustomRow({ item, field, edit }: { item: WorkItem; field: ItemField; edit: boolean }) {
  const update = useUpdate(item);
  const empty = isEmptyValue(field.type, field.value);
  if (field.type === 'checkbox') {
    return (
      <div className={styles.detailRow}>
        <div className={styles.detailLabel}>{field.name}</div>
        <div>
          <Toggle checked={(field.value as unknown) === true} disabled={!edit} aria-label={field.name} onCheckedChange={(v) => void update({ customFields: { [field.fieldId]: v } }).catch(() => {})} />
          {field.description && <p className={styles.small}>{field.description}</p>}
        </div>
      </div>
    );
  }
  return (
    <EditableRow
      label={field.name} readOnly={!edit} empty={empty} requiredEmpty={field.required && empty}
      display={field.type === 'url' ? String(field.value ?? '') : <ValueDisplay type={field.type} value={field.value} display={field.display} />}
      after={field.type === 'url' && typeof field.value === 'string' && URL_PATTERN.test(field.value)
        ? <a href={field.value} target="_blank" rel="noopener noreferrer" aria-label={t('customFields.openLink', { name: field.name })}><ExternalLink size={16} aria-hidden="true" /></a> : undefined}
    >
      {(close) => <CustomEditor field={field} update={update} close={close} spaceKey={item.spaceKey} />}
    </EditableRow>
  );
}

function CustomEditor({ field, update, close, spaceKey }: { field: ItemField; update: ReturnType<typeof useUpdate>; close: () => void; spaceKey: string }) {
  const toast = useToast();
  const [draft, setDraft] = useState<unknown>(field.value);
  const [error, setError] = useState<string>();
  const onBlurType = commitsOnBlur(field.type);

  const commit = async (value: unknown, fromBlur = false): Promise<boolean> => {
    if (JSON.stringify(value ?? null) === JSON.stringify(field.value ?? null)) return true;
    const problem = field.required && isEmptyValue(field.type, value) ? t('customFields.requiredNamed', { name: field.name }) : validateValue(field.type, value);
    if (problem) {
      setError(problem);
      if (fromBlur) toast.show({ type: 'error', message: problem });
      return false;
    }
    try {
      await update({ customFields: { [field.fieldId]: value ?? null } });
      return true;
    } catch (e) {
      if (e instanceof ApiError) {
        const message = e.fieldError(`customFields.${field.fieldId}`);
        if (message) setError(message);
      }
      return false;
    }
  };
  const change = (value: unknown) => {
    setDraft(value);
    setError(undefined);
    if (!onBlurType) {
      void commit(value).then((ok) => { if (ok && ['select', 'user', 'date'].includes(field.type)) close(); });
    }
  };
  return (
    <div
      onKeyDown={(e) => { if (e.key === 'Enter' && onBlurType && field.type !== 'paragraph') { e.preventDefault(); void commit(draft).then((ok) => { if (ok) close(); }); } }}
    >
      <CustomControl
        field={field} hideLabel value={draft} onChange={change} error={error} required={field.required} spaceKey={spaceKey} userName={field.display}
        onBlur={onBlurType ? () => void commit(draft, true) : undefined}
      />
    </div>
  );
}
