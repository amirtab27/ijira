import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { cx } from '../lib/cx';
import styles from './Button.module.css';
import { Spinner } from './Spinner';
import { Tooltip } from './Tooltip';

export type ButtonVariant = 'primary' | 'default' | 'subtle' | 'danger' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'default' | 'compact';
  /** Selected state, using the selected colours. */
  selected?: boolean;
  /** Spinner replaces the label, width held; a second click does nothing. */
  loading?: boolean;
  /** Icon before the label, or the only content of an icon button. */
  icon?: ReactNode;
  /** Required for icon buttons: the aria-label and tooltip text. */
  label?: string;
  /** Keeps a disabled button focusable and explains why in a tooltip. */
  disabledReason?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'default', selected, loading, icon, label, disabledReason,
    type = 'button', className, children, onClick, disabled, ...rest },
  ref,
) {
  const blocked = loading || Boolean(disabledReason);
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (blocked) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
  const button = (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-label={label}
      aria-busy={loading || undefined}
      aria-disabled={blocked || undefined}
      data-selected={selected || undefined}
      className={cx(styles.button, styles[variant], size === 'compact' && styles.compact, className)}
      onClick={handleClick}
      {...rest}
    >
      <span className={cx(styles.content, loading && styles.hidden)}>
        {icon}
        {children}
      </span>
      {loading && <Spinner delayed={false} className={styles.spinner} />}
    </button>
  );
  const tip = disabledReason ?? (variant === 'icon' && !disabled ? label : undefined);
  return tip ? <Tooltip content={tip}>{button}</Tooltip> : button;
});
