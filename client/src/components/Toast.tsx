import { CircleCheck, CircleX, Info, TriangleAlert, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';
import styles from './Toast.module.css';

export type ToastType = 'success' | 'information' | 'warning' | 'error';

export interface ToastOptions {
  type: ToastType;
  /** May hold links, such as the created item's key (WI-05). */
  message: ReactNode;
}

interface ToastEntry extends ToastOptions {
  id: number;
}

interface ToastApi {
  show: (toast: ToastOptions) => number;
  dismiss: (id: number) => void;
}

const MAX_VISIBLE = 3;
const AUTO_DISMISS_MS = 8000;
/** Errors and warnings need acting on, so they stay until closed. */
const AUTO_DISMISS: Record<ToastType, boolean> = { success: true, information: true, warning: false, error: false };

const ICONS = {
  success: <CircleCheck size={20} aria-hidden="true" style={{ color: 'var(--color-success-icon)' }} />,
  information: <Info size={20} aria-hidden="true" style={{ color: 'var(--color-information-icon)' }} />,
  warning: <TriangleAlert size={20} aria-hidden="true" style={{ color: 'var(--color-warning-icon)' }} />,
  error: <CircleX size={20} aria-hidden="true" style={{ color: 'var(--color-danger-default)' }} />,
};

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast needs a ToastProvider');
  return api;
}

function ToastItem({ toast, onClose }: { toast: ToastEntry; onClose: () => void }) {
  const remaining = useRef(AUTO_DISMISS_MS);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const auto = AUTO_DISMISS[toast.type];

  const pause = () => {
    if (!auto || !timer.current) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    remaining.current -= Date.now() - started.current;
  };
  const resume = useCallback(() => {
    if (!auto || timer.current) return;
    started.current = Date.now();
    timer.current = setTimeout(() => closeRef.current(), remaining.current);
  }, [auto]);

  useEffect(() => {
    resume();
    return () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, [resume]);

  return (
    <div
      role={toast.type === 'error' ? 'alert' : 'status'}
      className={styles.toast}
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
    >
      <span className={styles.icon}>{ICONS[toast.type]}</span>
      <div className={styles.message}>{toast.message}</div>
      <button type="button" className={styles.close} aria-label={t('toast.dismiss')} onClick={onClose}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

/** Bottom left, stacks to 3; the rest wait until there is room. Focus isn't moved. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((x) => x.id !== id));
  }, []);
  const show = useCallback((toast: ToastOptions) => {
    const id = nextId.current++;
    setToasts((list) => [...list, { ...toast, id }]);
    return id;
  }, []);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className={styles.region} role="region" aria-live="off" aria-label={t('toast.region')}>
          {toasts.slice(-MAX_VISIBLE).map((toast) => (
            <ToastItem key={toast.id} toast={toast} onClose={() => dismiss(toast.id)} />
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
