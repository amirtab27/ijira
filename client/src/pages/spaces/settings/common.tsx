import { useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ApiError } from '../../../api/client';
import { Button, MessageBanner } from '../../../components';
import { t } from '../../../i18n';

/** The standard load-failed banner with Try again. */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <MessageBanner type="error" action={<Button size="compact" onClick={onRetry}>{t('common.retry')}</Button>}>
      {t('spaceSettings.loadFailed')}
    </MessageBanner>
  );
}

export const isCode = (error: unknown, code: string): boolean => error instanceof ApiError && error.code === code;

/** Invalidate everything cached for one space's settings. */
export function useInvalidateSpace(key: string) {
  const queryClient = useQueryClient();
  return (...parts: string[]) => queryClient.invalidateQueries({ queryKey: ['space', key, ...parts] });
}

export function Section({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
