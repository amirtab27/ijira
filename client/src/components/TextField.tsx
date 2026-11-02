import { Search, X } from 'lucide-react';
import { forwardRef, useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { DEFAULT_TIME_SETTINGS, parseDuration, type TimeSettings } from '../lib/format';
import { Field } from './Field';
import styles from './TextField.module.css';

interface Common {
  label: ReactNode;
  hideLabel?: boolean;
  helper?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

type InputAttrs = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'required' | 'className'>;

export interface TextFieldProps extends Common, InputAttrs {
  /** `search` adds a leading icon and clear button; Esc clears when there is text. */
  variant?: 'text' | 'search';
  /** A control after the input, such as a show-password button. */
  trailing?: ReactNode;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, hideLabel, helper, error, required, value, onValueChange, className, variant = 'text', trailing, onKeyDown, id, ...rest },
  ref,
) {
  const search = variant === 'search';
  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (search && e.key === 'Escape' && value) {
      e.stopPropagation();
      onValueChange('');
    }
    onKeyDown?.(e);
  };
  return (
    <Field {...{ label, hideLabel, helper, error, required, id, className }}>
      {(control) => (
        <div className={cx(styles.box, Boolean(error) && styles.invalid, rest.readOnly && styles.readOnly, rest.disabled && styles.disabled)}>
          {search && <Search size={16} aria-hidden="true" className={styles.icon} />}
          <input
            ref={ref}
            type={search ? 'search' : 'text'}
            className={styles.input}
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            onKeyDown={handleKeyDown}
            {...control}
            {...rest}
          />
          {trailing}
          {search && value && (
            <button type="button" className={styles.clear} aria-label={t('field.clearSearch')} onClick={() => onValueChange('')}>
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </Field>
  );
});

export interface TextAreaProps extends Common, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'required' | 'className'> {}

export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
  { label, hideLabel, helper, error, required, value, onValueChange, className, id, rows = 3, ...rest },
  ref,
) {
  return (
    <Field {...{ label, hideLabel, helper, error, required, id, className }}>
      {(control) => (
        <div className={cx(styles.box, styles.multi, Boolean(error) && styles.invalid, rest.readOnly && styles.readOnly, rest.disabled && styles.disabled)}>
          <textarea
            ref={ref}
            rows={rows}
            className={styles.input}
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            {...control}
            {...rest}
          />
        </div>
      )}
    </Field>
  );
});

export interface DurationFieldProps extends TextFieldProps {
  /** Called on blur: whole minutes, or null if empty or invalid. */
  onMinutesChange?: (minutes: number | null) => void;
  timeSettings?: TimeSettings;
}

/** TT-02 format. Validates on blur, not while typing. */
export const DurationField = forwardRef<HTMLInputElement, DurationFieldProps>(function DurationField(
  { onMinutesChange, timeSettings = DEFAULT_TIME_SETTINGS, error, onBlur, onValueChange, ...rest },
  ref,
) {
  const [invalid, setInvalid] = useState(false);
  return (
    <TextField
      ref={ref}
      error={error ?? (invalid ? t('field.durationInvalid') : undefined)}
      onValueChange={(v) => {
        setInvalid(false);
        onValueChange(v);
      }}
      onBlur={(e) => {
        const text = e.target.value;
        const minutes = text.trim() ? parseDuration(text, timeSettings) : null;
        setInvalid(Boolean(text.trim()) && minutes === null);
        onMinutesChange?.(minutes);
        onBlur?.(e);
      }}
      {...rest}
    />
  );
});
