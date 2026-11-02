import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { createQueryClient } from '../api/queryClient';
import { AppRoutes } from '../App';
import { SessionWatcher } from '../app/session';
import { ShortcutProvider } from '../app/shortcuts';
import { ToastProvider } from '../components';
import { ForYouSourceProvider } from '../pages/forYou/ForYou';
import type { ForYouSource } from '../pages/forYou/source';
import { createMockSource } from '../pages/forYou/mockSource';

/** Exposes the current location for assertions. */
function LocationProbe() {
  const location = useLocation();
  return <div hidden data-testid="location">{location.pathname + location.search}</div>;
}

/** The whole app at a URL, against whatever fakeApi() set up. */
export function renderApp(url: string, source: ForYouSource = createMockSource(0)) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { ...queryClient.getDefaultOptions().queries, retry: false } });
  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <ToastProvider>
          <ShortcutProvider>
            <ForYouSourceProvider value={source}>
              <SessionWatcher />
              <AppRoutes />
              <LocationProbe />
            </ForYouSourceProvider>
          </ShortcutProvider>
        </ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...result, queryClient };
}
