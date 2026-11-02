import { t } from '../../i18n';
import { SPACE_ICON_KEYS, SPACE_ICONS, type SpaceIconKey } from './shared';
import styles from './spaces.module.css';

/** The 12 space icons (DA-06) as a radio grid. */
export function IconPicker({ value, onChange }: { value: SpaceIconKey; onChange: (icon: SpaceIconKey) => void }) {
  return (
    <div>
      <div className={styles.groupLabel} id="space-icon-label">{t('createSpace.icon')}</div>
      <div role="radiogroup" aria-labelledby="space-icon-label" className={styles.iconGrid}>
        {SPACE_ICON_KEYS.map((key) => {
          const Icon = SPACE_ICONS[key];
          return (
            <button
              key={key} type="button" role="radio" aria-checked={value === key} aria-label={t(`spaceIcon.${key}`)}
              tabIndex={value === key ? 0 : -1} className={styles.iconCell}
              onClick={() => onChange(key)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const next = SPACE_ICON_KEYS[(SPACE_ICON_KEYS.indexOf(key) + step + SPACE_ICON_KEYS.length) % SPACE_ICON_KEYS.length];
                onChange(next);
                (e.currentTarget.parentElement?.querySelector(`[aria-label="${t(`spaceIcon.${next}`)}"]`) as HTMLElement | null)?.focus();
              }}
            >
              <Icon size={20} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
