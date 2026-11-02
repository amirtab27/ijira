import { Construction } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { EmptyState, Spinner } from './components';
import { t } from './i18n';

// import.meta.env.DEV is false in production builds, so the preview and its chunk are left out.
const ComponentPreview = import.meta.env.DEV ? lazy(() => import('./dev/ComponentPreview')) : null;

/** Routes arrive with FE-1. The preview route exists in development only. */
export function App() {
  return (
    <Routes>
      {ComponentPreview && (
        <Route
          path="/dev/components"
          element={
            <Suspense fallback={<Spinner size={24} />}>
              <ComponentPreview />
            </Suspense>
          }
        />
      )}
      <Route
        path="*"
        element={
          <main>
            <EmptyState icon={Construction} title={t('app.placeholderTitle')} description={t('app.placeholderBody')} />
          </main>
        }
      />
    </Routes>
  );
}
