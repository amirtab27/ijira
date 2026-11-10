import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react';
import { useReturnFocus } from '../lib/portal';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { Button } from './Button';
import { MessageBanner } from './MessageBanner';
import styles from './SidePanel.module.css';
import { Skeleton } from './Spinner';

const RESIZE_STEP = 16;
/** Matches the layout.itemPanelWidth token, for before the panel is measured. */
const DEFAULT_WIDTH = 560;

export interface SidePanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  children?: ReactNode;
  loading?: boolean;
  /** Shows the failure message, with Retry if `onRetry` is given. */
  error?: boolean;
  onRetry?: () => void;
  /** Off for panels that stay open while the page behind is used, such as the board's item panel. */
  closeOnOutsideClick?: boolean;
  /** Defaults match layout.itemPanelMinWidth and itemPanelMaxWidth. */
  minWidth?: number;
  maxWidth?: number;
  /** Item panels resize between the itemPanel tokens; the notification panel is fixed. */
  variant?: 'item' | 'notification';
  /** Where focus goes on close, such as the card. Defaults to what had focus on open. */
  returnFocusRef?: RefObject<HTMLElement>;
}

/** Item view from boards, notification panel. Focus moves in; Esc closes and returns focus. */
export function SidePanel({ open, onOpenChange, title, children, loading, error, onRetry, closeOnOutsideClick = true, minWidth = 400, maxWidth = 800, returnFocusRef, variant = 'item' }: SidePanelProps) {
  const returnFocus = useReturnFocus(open, returnFocusRef);
  const [width, setWidth] = useState<number | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const clamp = (n: number) => Math.min(maxWidth, Math.max(minWidth, n));

  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => setWidth(clamp(window.innerWidth - ev.clientX));
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
  };
  const resizeKeys = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const current = width ?? (panelRef.current?.offsetWidth || DEFAULT_WIDTH);
    setWidth(clamp(current + (e.key === 'ArrowLeft' ? RESIZE_STEP : -RESIZE_STEP)));
  };

  return (
    <RD.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <RD.Portal>
        <RD.Content
          ref={panelRef}
          className={cx(styles.panel, variant === 'notification' && styles.fixed)}
          aria-describedby={undefined}
          tabIndex={-1}
          onOpenAutoFocus={(e) => { if (variant === 'notification') { e.preventDefault(); panelRef.current?.focus(); } }}
          onCloseAutoFocus={returnFocus}
          style={width ? { width } : undefined}
          onInteractOutside={(e) => { if (!closeOnOutsideClick) e.preventDefault(); }}
        >
          {variant === 'item' && <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t('panel.resize')}
            aria-valuemin={minWidth}
            aria-valuemax={maxWidth}
            aria-valuenow={width ?? DEFAULT_WIDTH}
            className={styles.handle}
            onPointerDown={startResize}
            onKeyDown={resizeKeys}
          />}
          <div className={styles.header}>
            <RD.Title className={styles.title}>{title}</RD.Title>
            <RD.Close asChild>
              <Button variant="icon" label={t('common.close')} icon={<X size={20} aria-hidden="true" />} />
            </RD.Close>
          </div>
          <div className={styles.body} aria-busy={loading || undefined}>
            {loading ? (
              <div className={styles.skeletons}><Skeleton height="var(--space-300)" /><Skeleton /><Skeleton /><Skeleton width="60%" /></div>
            ) : error ? (
              <MessageBanner type="error" action={onRetry && <Button size="compact" onClick={onRetry}>{t('common.retry')}</Button>}>
                {t('panel.failed')}
              </MessageBanner>
            ) : (
              children
            )}
          </div>
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
