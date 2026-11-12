import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { PortalContainerProvider, useReturnFocus } from '../lib/portal';
import { Button } from './Button';
import { MessageBanner } from './MessageBanner';
import styles from './Modal.module.css';

const FIRST_FIELD =
  'fieldset input:not([disabled]):not([type="hidden"]), fieldset textarea:not([disabled]), fieldset select:not([disabled]), fieldset [contenteditable="true"], footer button:not([disabled])';

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  size?: 'small' | 'medium' | 'large';
  children: ReactNode;
  /** Action buttons, right-aligned, primary last. */
  footer?: ReactNode;
  /** Content at the footer's left, such as "Create another" (WI-05). */
  footerLeft?: ReactNode;
  /** Locks fields and blocks closing while a submit runs. Show `loading` on the primary button. */
  submitting?: boolean;
  /** Server error, shown at the top of the body. */
  error?: ReactNode;
  /** Unsaved changes: closing asks first. */
  dirty?: boolean;
  /** Runs on Ctrl/Cmd+Enter. */
  onSubmit?: () => void;
  /** Where focus goes on close. Defaults to what had focus on open; set it when a menu opens this. */
  returnFocusRef?: RefObject<HTMLElement>;
}

/** Focus moves in, is trapped, and returns to the trigger on close. Esc cancels. */
export function Modal({ open, onOpenChange, title, size = 'medium', children, footer, footerLeft, submitting, error, dirty, onSubmit, returnFocusRef }: ModalProps) {
  const returnFocus = useReturnFocus(open, returnFocusRef);
  const [confirming, setConfirming] = useState(false);
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null);

  const requestClose = (next: boolean) => {
    if (next) {
      onOpenChange(true);
    } else if (!submitting) {
      if (dirty) setConfirming(true);
      else onOpenChange(false);
    }
  };
  const handleKeyDown = (e: KeyboardEvent) => {
    if (onSubmit && !submitting && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <RD.Root open={open} onOpenChange={requestClose}>
      <RD.Portal>
        <RD.Overlay className={styles.overlay}>
          <RD.Content
            ref={setContentEl}
            className={cx(styles.modal, styles[size])}
            aria-describedby={undefined}
            onKeyDown={handleKeyDown}
            onCloseAutoFocus={returnFocus}
            onOpenAutoFocus={(e) => {
              // Start in the first field, not the header's Close button: its tooltip would
              // otherwise take the first Esc.
              const first = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(FIRST_FIELD);
              if (first) {
                e.preventDefault();
                first.focus();
              }
            }}
          >
            <PortalContainerProvider value={contentEl}>
              <div className={styles.header}>
                <RD.Title className={styles.title}>{title}</RD.Title>
                <RD.Close asChild>
                  <Button variant="icon" label={t('common.close')} disabled={submitting} icon={<X size={20} aria-hidden="true" />} />
                </RD.Close>
              </div>
              {/* A fieldset can't be a shrinking flex child, so the scroller is a div around it. */}
              <div className={styles.body} data-modal-body="">
                <fieldset className={styles.fields} disabled={submitting}>
                  {error && <MessageBanner type="error">{error}</MessageBanner>}
                  {children}
                </fieldset>
              </div>
              {(footer || footerLeft) && (
                <footer className={styles.footer}>
                  <div className={styles.footerLeft}>{footerLeft}</div>
                  <div className={styles.actions}>{footer}</div>
                </footer>
              )}
            </PortalContainerProvider>
            {confirming && (
              <ConfirmDialog
                open
                onOpenChange={(o) => { if (!o) setConfirming(false); }}
                title={t('dialog.unsavedTitle')}
                confirmLabel={t('dialog.discard')}
                cancelLabel={t('dialog.keepEditing')}
                destructive
                onConfirm={() => {
                  setConfirming(false);
                  onOpenChange(false);
                }}
              >
                {t('dialog.unsavedBody')}
              </ConfirmDialog>
            )}
          </RD.Content>
        </RD.Overlay>
      </RD.Portal>
    </RD.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Names the thing: "Delete PTB-61?" */
  title: ReactNode;
  children?: ReactNode;
  /** Repeats the verb: "Delete" */
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  submitting?: boolean;
  error?: ReactNode;
  onConfirm: () => void;
}

export function ConfirmDialog({ open, onOpenChange, title, children, confirmLabel, cancelLabel, destructive, submitting, error, onConfirm }: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      size="small"
      submitting={submitting}
      error={error}
      footer={
        <>
          <Button variant="subtle" disabled={submitting} onClick={() => onOpenChange(false)}>
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} loading={submitting} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
