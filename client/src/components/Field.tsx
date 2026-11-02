import { useId, type ReactNode } from 'react';
import { cx } from '../lib/cx';
import styles from './Field.module.css';

/** ARIA and id wiring to spread onto the field's control. */
export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  'aria-required'?: true;
}

export interface FieldProps {
  label: ReactNode;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
  required?: boolean;
  helper?: ReactNode;
  error?: ReactNode;
  id?: string;
  className?: string;
  children: (control: FieldControlProps) => ReactNode;
}

/** Label above, control, helper or error below. Red asterisk if required (WI-04). */
export function Field({ label, hideLabel, required, helper, error, id, className, children }: FieldProps) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const messageId = `${controlId}-message`;
  const message = error ?? helper;
  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={controlId} className={cx(styles.label, hideLabel && 'sr-only')}>
        {label}
        {required && <span aria-hidden="true" className={styles.required}> *</span>}
      </label>
      {children({
        id: controlId,
        'aria-describedby': message ? messageId : undefined,
        'aria-invalid': error ? true : undefined,
        'aria-required': required ? true : undefined,
      })}
      {message && (
        <div id={messageId} className={cx(styles.message, Boolean(error) && styles.error)}>
          {message}
        </div>
      )}
    </div>
  );
}
