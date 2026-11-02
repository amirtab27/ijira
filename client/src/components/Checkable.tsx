import * as RC from '@radix-ui/react-checkbox';
import * as RR from '@radix-ui/react-radio-group';
import * as RS from '@radix-ui/react-switch';
import { Check, Minus } from 'lucide-react';
import { forwardRef, useId, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { cx } from '../lib/cx';
import styles from './Checkable.module.css';
import { Spinner } from './Spinner';

export interface CheckboxProps extends ComponentPropsWithoutRef<typeof RC.Root> {
  /** Visible label. Without one, give an aria-label. */
  label?: ReactNode;
  invalid?: boolean;
}

/** Checked, unchecked, indeterminate, invalid. Space toggles. */
export const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(function Checkbox(
  { label, invalid, className, id, ...rest },
  ref,
) {
  const autoId = useId();
  const box = (
    <RC.Root
      ref={ref}
      id={id ?? autoId}
      aria-invalid={invalid || undefined}
      className={cx(styles.box, invalid && styles.invalid, className)}
      {...rest}
    >
      <RC.Indicator className={styles.indicator}>
        {rest.checked === 'indeterminate' ? <Minus size={12} aria-hidden="true" /> : <Check size={12} aria-hidden="true" />}
      </RC.Indicator>
    </RC.Root>
  );
  if (!label) return box;
  return (
    <span className={styles.row}>
      {box}
      <label htmlFor={id ?? autoId} className={styles.label}>{label}</label>
    </span>
  );
});

export interface RadioOption {
  value: string;
  label: ReactNode;
  disabled?: boolean;
}

export interface RadioGroupProps {
  'aria-label'?: string;
  'aria-labelledby'?: string;
  options: RadioOption[];
  value?: string;
  onValueChange: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Arrows move and select. */
export function RadioGroup({ options, value, onValueChange, invalid, disabled, className, ...aria }: RadioGroupProps) {
  const baseId = useId();
  return (
    <RR.Root className={cx(styles.group, className)} value={value} onValueChange={onValueChange} disabled={disabled} aria-invalid={invalid || undefined} {...aria}>
      {options.map((o, i) => (
        <span key={o.value} className={styles.row}>
          <RR.Item id={`${baseId}-${i}`} value={o.value} disabled={o.disabled} className={cx(styles.radio, invalid && styles.invalid)}>
            <RR.Indicator className={styles.dot} />
          </RR.Item>
          <label htmlFor={`${baseId}-${i}`} className={styles.label}>{o.label}</label>
        </span>
      ))}
    </RR.Root>
  );
}

export interface ToggleProps extends ComponentPropsWithoutRef<typeof RS.Root> {
  label?: ReactNode;
  /** Change in progress: shows a spinner and blocks another toggle. */
  saving?: boolean;
}

/** On and off settings (SC-09, SC-20). Space toggles. */
export const Toggle = forwardRef<HTMLButtonElement, ToggleProps>(function Toggle(
  { label, saving, className, id, disabled, ...rest },
  ref,
) {
  const autoId = useId();
  return (
    <span className={styles.row}>
      <RS.Root
        ref={ref}
        id={id ?? autoId}
        disabled={disabled || saving}
        aria-busy={saving || undefined}
        className={cx(styles.switch, className)}
        {...rest}
      >
        <RS.Thumb className={styles.thumb} />
      </RS.Root>
      {label && <label htmlFor={id ?? autoId} className={styles.label}>{label}</label>}
      {saving && <Spinner delayed={false} />}
    </span>
  );
});

export interface CountBadgeProps {
  count: number;
  /** Larger counts show as "99+". */
  max?: number;
  className?: string;
}

/** Decorative number: put the full wording in the parent's aria-label. */
export function CountBadge({ count, max = 99, className }: CountBadgeProps) {
  return (
    <span aria-hidden="true" className={cx(styles.badge, className)}>
      {count > max ? `${max}+` : count}
    </span>
  );
}
