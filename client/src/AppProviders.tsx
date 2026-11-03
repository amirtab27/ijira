import { QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { createQueryClient } from './api/queryClient';
import { SessionWatcher } from './app/session';
import { ShortcutProvider } from './app/shortcuts';
import { ToastProvider } from './components';
import { createApiSource } from './pages/forYou/apiSource';
import { ForYouSourceProvider } from './pages/forYou/ForYou';

/**
 * For you runs on fictional data in development until BE-7 and BE-5 publish their endpoints.
 * A production build has no mock: the lists show their error state rather than fake work items.
 */
const forYouSource = createApiSource();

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
