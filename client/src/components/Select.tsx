import * as RP from '@radix-ui/react-popover';
import { ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { usePortalContainer } from '../lib/portal';
import { Avatar, type AvatarUser } from './Avatar';
import { Field } from './Field';
import styles from './Select.module.css';
import { Spinner } from './Spinner';
import { Tag } from './Tag';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  /** Icon or avatar before the label. */
  leading?: ReactNode;
  disabled?: boolean;
}

const ASYNC_DEBOUNCE_MS = 200;

interface ComboboxProps {
  label: ReactNode;
  hideLabel?: boolean;
  helper?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  /** Fixed options, filtered by typing. */
  options?: SelectOption[];
  /** Server search; replaces `options`. */
  loadOptions?: (query: string) => Promise<SelectOption[]>;
  /** Options to show above the filtered list whatever is typed. */
  pinned?: SelectOption[];
}

function useAsyncOptions(loadOptions: ComboboxProps['loadOptions'], query: string, active: boolean) {
  const [state, setState] = useState<{ options: SelectOption[]; loading: boolean }>({ options: [], loading: false });
  useEffect(() => {
    if (!loadOptions || !active) return undefined;
    let current = true;
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      loadOptions(query).then(
        (options) => { if (current) setState({ options, loading: false }); },
        () => { if (current) setState({ options: [], loading: false }); },
      );
    }, ASYNC_DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [loadOptions, query, active]);
  return state;
}

function Combobox({
  label, hideLabel, helper, error, required, disabled, placeholder, className, options, loadOptions, pinned,
  multiple, selected, onPick, onRemove, onClear,
}: ComboboxProps & {
  multiple: boolean;
  selected: SelectOption[];
  onPick: (option: SelectOption) => void;
  onRemove?: (option: SelectOption) => void;
  onClear?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const anchorRef = useRef<HTMLDivElement>(null);
  const baseId = useId();
  const listId = `${baseId}-list`;
  const container = usePortalContainer();
  const asyncState = useAsyncOptions(loadOptions, query, open);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const source = loadOptions
      ? asyncState.options
      : (options ?? []).filter((o) => !q || o.label.toLowerCase().includes(q));
    // A pinned row ("Assign to me") and the same person in the list must not both appear: option values are the row keys.
    const seen = new Set((pinned ?? []).map((o) => o.value));
    return [...(pinned ?? []), ...source.filter((o) => !seen.has(o.value) && seen.add(o.value))];
  }, [query, loadOptions, asyncState.options, options, pinned]);

  const isSelected = (o: SelectOption) => selected.some((s) => s.value === o.value);
  const optionId = (i: number) => `${baseId}-option-${i}`;
  const activeOption = open ? visible[active] : undefined;

  const openList = () => {
    if (!disabled) setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setQuery('');
    setActive(0);
  };
  const pick = (option: SelectOption) => {
    if (option.disabled) return;
    if (multiple && isSelected(option)) onRemove?.(option);
    else onPick(option);
    if (multiple) {
      setQuery('');
    } else {
      close();
    }
    inputRef.current?.focus();
  };
  const move = (delta: number) => {
    if (visible.length === 0) return;
    setActive((i) => (i + delta + visible.length) % visible.length);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (open) move(1);
        else openList();
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (open) move(-1);
        break;
      case 'Enter':
        if (open && activeOption) {
          e.preventDefault();
          pick(activeOption);
        }
        break;
      case 'Backspace':
        if (multiple && !query && selected.length > 0) onRemove?.(selected[selected.length - 1]);
        break;
      case 'Tab':
        close();
        break;
      default:
    }
  };

  const single = !multiple ? selected[0] : undefined;

  return (
    <Field {...{ label, hideLabel, helper, error, required, className }}>
      {(control) => (
        <RP.Root open={open} onOpenChange={(o) => { if (!o) close(); }}>
          <RP.Anchor asChild>
            <div
              ref={anchorRef}
              className={cx(styles.control, Boolean(error) && styles.invalid, disabled && styles.disabled)}
              onClick={(e) => {
                inputRef.current?.focus();
                // Removing a tag or clearing mustn't open the list.
                if (!(e.target as HTMLElement).closest('button')) openList();
              }}
            >
              {multiple && selected.map((o) => (
                <Tag key={o.value} onRemove={disabled ? undefined : () => onRemove?.(o)}>{o.label}</Tag>
              ))}
              {!open && single?.leading && <span aria-hidden="true" className={styles.leading}>{single.leading}</span>}
              <input
                {...control}
                ref={inputRef}
                role="combobox"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-autocomplete="list"
                aria-activedescendant={activeOption ? optionId(active) : undefined}
                autoComplete="off"
                disabled={disabled}
                className={cx(styles.input, single && !open && styles.withValue)}
                placeholder={single ? single.label : placeholder}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                  openList();
                }}
                onKeyDown={onKeyDown}
              />
              {onClear && single && !disabled && (
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={t('field.clear')}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClear();
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
              <ChevronDown size={16} aria-hidden="true" className={styles.caret} />
            </div>
          </RP.Anchor>
          <RP.Portal container={container}>
            <RP.Content
              className={styles.popup}
              role="presentation"
              align="start"
              sideOffset={4}
              collisionBoundary={container ?? undefined} collisionPadding={8}
              onOpenAutoFocus={(e) => e.preventDefault()}
              onCloseAutoFocus={(e) => e.preventDefault()}
              onInteractOutside={(e) => {
                if (anchorRef.current?.contains(e.target as Node)) e.preventDefault();
              }}
            >
              <ul id={listId} role="listbox" aria-multiselectable={multiple || undefined} aria-label={typeof label === 'string' ? label : undefined} className={styles.list}>
                {visible.map((o, i) => (
                  <li
                    key={o.value}
                    id={optionId(i)}
                    role="option"
                    aria-selected={isSelected(o)}
                    aria-disabled={o.disabled || undefined}
                    className={cx(styles.option, i === active && styles.active, isSelected(o) && styles.selected, o.disabled && styles.optionDisabled)}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o)}
                  >
                    {o.leading && <span aria-hidden="true" className={styles.leading}>{o.leading}</span>}
                    <span className={styles.optionText}>
                      <span>{o.label}</span>
                      {o.description && <span className={styles.description}>{o.description}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {asyncState.loading ? (
                <div className={styles.status}><Spinner /></div>
              ) : visible.length === 0 ? (
                <div className={styles.status}>{t('field.noMatches')}</div>
              ) : null}
            </RP.Content>
          </RP.Portal>
        </RP.Root>
      )}
    </Field>
  );
}

export interface SelectProps extends ComboboxProps {
  value: SelectOption | null;
  onChange: (option: SelectOption | null) => void;
  clearable?: boolean;
}

/** Combobox pattern: Down opens, arrows move, Enter selects, Esc closes, typing filters. */
export function Select({ value, onChange, clearable, ...rest }: SelectProps) {
  return (
    <Combobox
      {...rest}
      multiple={false}
      selected={value ? [value] : []}
      onPick={onChange}
      onClear={clearable ? () => onChange(null) : undefined}
    />
  );
}

export interface MultiSelectProps extends ComboboxProps {
  value: SelectOption[];
  onChange: (options: SelectOption[]) => void;
}

/** Chosen values show as removable tags; Backspace removes the last. */
export function MultiSelect({ value, onChange, ...rest }: MultiSelectProps) {
  return (
    <Combobox
      {...rest}
      multiple
      selected={value}
      onPick={(o) => onChange([...value, o])}
      onRemove={(o) => onChange(value.filter((v) => v.value !== o.value))}
    />
  );
}

/** The reserved option value meaning "no assignee". */
export const UNASSIGNED_VALUE = '__unassigned__';

export interface UserPickerProps extends Omit<ComboboxProps, 'options' | 'loadOptions' | 'pinned'> {
  /** Null means unassigned. May be deactivated: it still displays, but can't be chosen (US-02). */
  value: AvatarUser | null;
  onChange: (user: AvatarUser | null) => void;
  users?: AvatarUser[];
  loadUsers?: (query: string) => Promise<AvatarUser[]>;
  /** Adds the "Unassigned" option. */
  allowUnassigned?: boolean;
  /** The signed-in user, to add "Assign to me". */
  currentUser?: AvatarUser;
}

const userOption = (user: AvatarUser): SelectOption => ({
  value: user.id,
  label: user.deactivated ? t('avatar.deactivated', { name: user.name }) : user.name,
  leading: <Avatar user={user} size="small" showTooltip={false} />,
});
const unassignedOption = (): SelectOption => ({
  value: UNASSIGNED_VALUE,
  label: t('common.unassigned'),
  leading: <Avatar user={null} size="small" showTooltip={false} />,
});

export function UserPicker({ value, onChange, users, loadUsers, allowUnassigned, currentUser, ...rest }: UserPickerProps) {
  const byValue = useRef(new Map<string, AvatarUser>());
  const toOptions = (list: AvatarUser[]) =>
    list.filter((u) => !u.deactivated).map((u) => {
      byValue.current.set(u.id, u);
      return userOption(u);
    });
  const options = users ? toOptions(users) : undefined;
  const loadOptions = useMemo(
    () => (loadUsers ? (q: string) => loadUsers(q).then(toOptions) : undefined),
    [loadUsers],
  );
  const pinned: SelectOption[] = [];
  if (allowUnassigned) pinned.push(unassignedOption());
  if (currentUser && !currentUser.deactivated) {
    byValue.current.set(currentUser.id, currentUser);
    pinned.push({ ...userOption(currentUser), value: currentUser.id, label: t('common.assignToMe') });
  }
  const shownOptions = options?.filter((o) => o.value !== currentUser?.id || !currentUser);
  const selected = value ? userOption(value) : allowUnassigned ? unassignedOption() : null;
  return (
    <Select
      {...rest}
      options={shownOptions}
      loadOptions={loadOptions}
      pinned={pinned}
      value={selected}
      onChange={(o) => {
        if (!o || o.value === UNASSIGNED_VALUE) onChange(null);
        else onChange(byValue.current.get(o.value) ?? null);
      }}
    />
  );
}
