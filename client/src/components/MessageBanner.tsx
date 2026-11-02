import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../lib/cx';
import styles from './MessageBanner.module.css';

export type BannerType = 'information' | 'warning' | 'error' | 'success';

const ICONS = { information: Info, warning: TriangleAlert, error: CircleX, success: CircleCheck };

export interface MessageBannerProps {
  type: BannerType;
  children: ReactNode;
  /** Optional action, such as a link or button. */
  action?: ReactNode;
  className?: string;
}

/** Dialog or page message, such as SC-16's blocked message. */
export function MessageBanner({ type, children, action, className }: MessageBannerProps) {
  const Icon = ICONS[type];
  return (
    <div role={type === 'error' ? 'alert' : 'status'} className={cx(styles.banner, styles[type], className)}>
      <Icon size={16} aria-hidden="true" className={styles.icon} />
      <div className={styles.text}>{children}</div>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
