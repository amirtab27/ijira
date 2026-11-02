import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { Button } from './Button';
import styles from './InlineEdit.module.css';
import { Spinner } from './Spinner';
import { TextField } from './TextField';
import { useToast } from './Toast';

export interface InlineEditorApi<T> {
  value: T;
  onChange: (value: T) => void;
  /** Saves now, for editors that commit on their own, such as a select. */
  save: () => void;
  error?: string;
  label: string;
}

export interface InlineEditProps<T> {
  /** Field name, for labels. */
  label: string;
  value: T;
  /** Rejecting reverts the field and shows a toast. */
  onSave: (value: T) => Promise<void>;
  /** Returns a message to keep the editor open. */
  validate?: (value: T) => string | undefined;
  isEmpty?: (value: T) => boolean;
  renderRead?: (value: T) => ReactNode;
  /** The matching input. Defaults to a text field, for string values. */
  renderEditor?: (api: InlineEditorApi<T>) => ReactNode;
  /** No edit permission: plain text with no hover. */
  readOnly?: boolean;
  /** Rich text doesn't save on blur. */
  saveOnBlur?: boolean;
  /** Enter inserts a line in multi-line editors, so it mustn't save. */
  saveOnEnter?: boolean;
  failureMessage?: string;
  className?: string;
}

/** Read view; click or Enter edits; Enter saves, Esc cancels, focus returns to the read view. */
export function InlineEdit<T = string>({
  label, value, onSave, validate, isEmpty, renderRead, renderEditor, readOnly, saveOnBlur = true, saveOnEnter = true, failureMessage, className,
}: InlineEditProps<T>) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  // The draft is set on opening only, so a live update can't overwrite an open editor (N-LIVE).
  const [draft, setDraft] = useState(value);
  const [optimistic, setOptimistic] = useState<{ value: T } | null>(null);
  const [error, setError] = useState<string>();
  const readRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const restoreFocus = useRef(false);
  const toast = useToast();

  useEffect(() => {
    if (!editing && restoreFocus.current) {
      restoreFocus.current = false;
      readRef.current?.focus();
    }
  }, [editing]);

  useEffect(() => {
    if (editing) boxRef.current?.querySelector<HTMLElement>('input, textarea, [contenteditable="true"]')?.focus();
  }, [editing]);

  const open = () => {
    setDraft(value);
    setError(undefined);
    setEditing(true);
  };
  const cancel = () => {
    restoreFocus.current = true;
    setEditing(false);
    setError(undefined);
  };
  const save = async (focusBack: boolean) => {
    if (saving) return;
    const message = validate?.(draft);
    if (message) {
      setError(message);
      return;
    }
    restoreFocus.current = focusBack;
    setEditing(false);
    setError(undefined);
    if (draft === value) return;
    setOptimistic({ value: draft });
    setSaving(true);
    try {
      await onSave(draft);
    } catch {
      toast.show({ type: 'error', message: failureMessage ?? t('inlineEdit.failed') });
    } finally {
      setOptimistic(null);
      setSaving(false);
    }
  };

  const shown = optimistic ? optimistic.value : value;
  const empty = isEmpty ? isEmpty(shown) : shown === '' || shown === null || shown === undefined;
  const read = empty ? (
    <span className={styles.placeholder}>{t('common.add')}</span>
  ) : renderRead ? renderRead(shown) : String(shown);

  if (readOnly) return <div className={cx(styles.plain, className)}>{empty ? null : read}</div>;

  if (!editing) {
    return (
      <div className={cx(styles.root, className)}>
        <button
          ref={readRef}
          type="button"
          className={styles.read}
          aria-busy={saving || undefined}
          onClick={() => { if (!saving) open(); }}
        >
          <span className="sr-only">{t('inlineEdit.edit', { label })}, </span>
          <span className={styles.readValue}>{read}</span>
          {saving && <Spinner delayed={false} />}
        </button>
      </div>
    );
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      cancel();
    } else if (e.key === 'Enter' && saveOnEnter && (e.target as HTMLElement).tagName === 'INPUT' && !e.defaultPrevented) {
      e.preventDefault();
      void save(true);
    }
  };
  const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (saveOnBlur && !e.currentTarget.contains(e.relatedTarget)) void save(false);
  };

  return (
    <div ref={boxRef} className={cx(styles.root, className)} onKeyDown={handleKeyDown} onBlur={handleBlur}>
      {renderEditor ? (
        renderEditor({ value: draft, onChange: setDraft, save: () => void save(true), error, label })
      ) : (
        <TextField
          hideLabel
          label={label}
          value={draft as unknown as string}
          onValueChange={(v) => setDraft(v as unknown as T)}
          error={error}
        />
      )}
      <div className={styles.actions}>
        <Button variant="default" size="compact" label={t('inlineEdit.confirm')} className={styles.action} icon={<Check size={16} aria-hidden="true" />} onClick={() => void save(true)} />
        <Button variant="default" size="compact" label={t('inlineEdit.cancel')} className={styles.action} icon={<X size={16} aria-hidden="true" />} onClick={cancel} />
      </div>
    </div>
  );
}
