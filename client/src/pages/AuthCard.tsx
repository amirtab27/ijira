import { Eye, EyeOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../i18n';
import styles from './AuthCard.module.css';

/** The centred card shared by sign-in and the new-password step. No shell. */
export function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <img src="/integra-logo.png" alt={t('signIn.logoAlt')} width={112} height={48} className={styles.logo} />
        <h1 className={styles.title}>{title}</h1>
        {children}
      </div>
    </main>
  );
}

/** The show or hide password toggle, with aria-pressed. */
export function RevealButton({ shown, onToggle, disabled }: { shown: boolean; onToggle: () => void; disabled?: boolean }) {
  const Icon = shown ? EyeOff : Eye;
  return (
    <button
      type="button"
      className={styles.reveal}
      aria-pressed={shown}
      aria-label={t(shown ? 'signIn.hidePassword' : 'signIn.showPassword')}
      disabled={disabled}
      onClick={onToggle}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  );
}

export { styles as authStyles };
