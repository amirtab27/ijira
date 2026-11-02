import { t } from '../i18n';
import { cx } from '../lib/cx';
import { DEFAULT_TIME_SETTINGS, formatDuration, type TimeSettings } from '../lib/format';
import styles from './ProgressBar.module.css';

const percent = (part: number, total: number) => (total > 0 ? (part / total) * 100 : 0);

export interface ChildProgressProps {
  done: number;
  total: number;
  className?: string;
}

/** "21 of 27 done", counted by status category (P-07). */
export function ChildProgress({ done, total, className }: ChildProgressProps) {
  const text = t('progress.childDone', { done, total });
  return (
    <div className={cx(styles.root, className)}>
      <div role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className={styles.track}>
        <div className={styles.done} style={{ width: `${percent(done, total)}%` }} />
      </div>
      <span className={styles.text}>{text}</span>
    </div>
  );
}

export interface SegmentedProgressProps {
  todo: number;
  inProgress: number;
  done: number;
  className?: string;
}

/** One bar with a segment per status category. */
export function SegmentedProgress({ todo, inProgress, done, className }: SegmentedProgressProps) {
  const total = todo + inProgress + done;
  const text = t('progress.segmented', { todo, inProgress, done });
  return (
    <div className={cx(styles.root, className)}>
      <div role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} className={cx(styles.track, styles.segmented)}>
        <div className={styles.done} style={{ width: `${percent(done, total)}%` }} />
        <div className={styles.inProgress} style={{ width: `${percent(inProgress, total)}%` }} />
      </div>
      <span className={styles.text}>{text}</span>
    </div>
  );
}

export interface TimeProgressProps {
  /** All in whole minutes. */
  logged: number;
  remaining: number;
  /** Null when no original estimate is set. */
  original: number | null;
  timeSettings?: TimeSettings;
  className?: string;
}

/** Logged and remaining, with the original estimate marked (TT-03). */
export function TimeProgress({ logged, remaining, original, timeSettings = DEFAULT_TIME_SETTINGS, className }: TimeProgressProps) {
  const fmt = (minutes: number) => formatDuration(minutes, timeSettings);
  const scale = Math.max(logged + remaining, original ?? 0);
  const over = original !== null && logged > original;
  const parts = [t('progress.timeLogged', { duration: fmt(logged) }), t('progress.timeRemaining', { duration: fmt(remaining) })];
  const text = parts.join(', ');
  return (
    <div className={cx(styles.root, className)}>
      <div role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={scale} aria-valuenow={logged} className={styles.track}>
        <div className={over ? styles.over : styles.inProgress} style={{ width: `${percent(logged, scale)}%` }} />
        {original !== null && <span className={styles.marker} style={{ left: `${percent(original, scale)}%` }} />}
      </div>
      <div className={styles.textRow}>
        <span className={styles.text}>{parts[0]}</span>
        <span className={styles.text}>{parts[1]}</span>
      </div>
      {original !== null && (
        <span className={cx(styles.text, over && styles.overText)}>
          {over
            ? t('progress.timeOver', { duration: fmt(logged - original) })
            : t('progress.timeOriginal', { duration: fmt(original) })}
        </span>
      )}
    </div>
  );
}
