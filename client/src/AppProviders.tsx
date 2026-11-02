import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { createQueryClient } from './api/queryClient';
import { SessionWatcher } from './app/session';
import { ShortcutProvider } from './app/shortcuts';
import { ToastProvider } from './components';
import { createMockSource } from './pages/forYou/mockSource';
import { ForYouSourceProvider } from './pages/forYou/ForYou';
import { unavailableSource } from './pages/forYou/source';

/**
 * For you runs on fictional data in development until BE-7 and BE-5 publish their endpoints.
 * A production build has no mock: the lists show their error state rather than fake work items.
 */
const forYouSource = import.meta.env.DEV ? createMockSource() : unavailableSource;

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <ShortcutProvider>
            <ForYouSourceProvider value={forYouSource}>
              <SessionWatcher />
              {children}
            </ForYouSourceProvider>
          </ShortcutProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
