import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Spinner } from './components';
import { NewPassword } from './pages/NewPassword';
import { SignIn } from './pages/SignIn';
import { ForYou } from './pages/forYou/ForYou';
import { PageState } from './shell/PageState';
import { SignedInShell } from './shell/Shell';

// Pages load on demand, so the first screen doesn't carry every other one (FE-14, performance).
const DashboardsPage = lazy(() => import('./pages/dashboards/DashboardsPage').then((m) => ({ default: m.DashboardsPage })));
const DashboardPage = lazy(() => import('./pages/dashboards/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const Profile = lazy(() => import('./pages/profile/Profile').then((m) => ({ default: m.Profile })));
const UserAdmin = lazy(() => import('./pages/users/UserAdmin').then((m) => ({ default: m.UserAdmin })));
const SpacesAdmin = lazy(() => import('./pages/spaces/SpacesAdmin').then((m) => ({ default: m.SpacesAdmin })));
const SpaceSettings = lazy(() => import('./pages/spaces/settings/SpaceSettings').then((m) => ({ default: m.SpaceSettings })));
const SpaceDirectory = lazy(() => import('./pages/spaces/SpaceDirectory').then((m) => ({ default: m.SpaceDirectory })));
const SpaceHome = lazy(() => import('./pages/spaces/SpaceHome').then((m) => ({ default: m.SpaceHome })));
const StatusAdmin = lazy(() => import('./pages/workflows/StatusAdmin').then((m) => ({ default: m.StatusAdmin })));
const CustomFieldsPage = lazy(() => import('./pages/customFields/CustomFieldsPage').then((m) => ({ default: m.CustomFieldsPage })));
const WorkflowEditor = lazy(() => import('./pages/workflows/WorkflowEditor').then((m) => ({ default: m.WorkflowEditor })));
const WorkflowList = lazy(() => import('./pages/workflows/WorkflowList').then((m) => ({ default: m.WorkflowList })));
const WorkItemPage = lazy(() => import('./pages/workItem/WorkItemPage').then((m) => ({ default: m.WorkItemPage })));
const BoardPage = lazy(() => import('./pages/board/BoardPage').then((m) => ({ default: m.BoardPage })));
const BoardSettingsPage = lazy(() => import('./pages/board/BoardSettingsPage').then((m) => ({ default: m.BoardSettingsPage })));
const TimeTrackingSettings = lazy(() => import('./pages/time/TimeTrackingSettings').then((m) => ({ default: m.TimeTrackingSettings })));
const Timesheet = lazy(() => import('./pages/time/Timesheet').then((m) => ({ default: m.Timesheet })));
const GroupList = lazy(() => import('./pages/groups/Groups').then((m) => ({ default: m.GroupList })));
const GroupPage = lazy(() => import('./pages/groups/Groups').then((m) => ({ default: m.GroupPage })));
const FiltersPage = lazy(() => import('./pages/search/FiltersPage').then((m) => ({ default: m.FiltersPage })));
const SearchPage = lazy(() => import('./pages/search/SearchPage').then((m) => ({ default: m.SearchPage })));
const Page = ({ children }: { children: ReactNode }) => <Suspense fallback={<div style={{ padding: 24 }}><Spinner size={24} /></div>}>{children}</Suspense>;

// import.meta.env.DEV is false in production builds, so the preview and its chunk are left out.
const ComponentPreview = import.meta.env.DEV ? lazy(() => import('./dev/ComponentPreview')) : null;

/** Routes from shell.md section 6 that exist so far. Others join with their packages. */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route path="/signin/new-password" element={<NewPassword />} />
      {ComponentPreview && (
        <Route path="/dev/components" element={<Suspense fallback={<Spinner size={24} />}><ComponentPreview /></Suspense>} />
      )}
      <Route element={<SignedInShell />}>
        <Route index element={<Navigate to="/for-you" replace />} />
        <Route path="/for-you" element={<ForYou />} />
        <Route path="/for-you/:tab" element={<ForYou />} />
        <Route path="/profile" element={<Page><Profile /></Page>} />
        <Route path="/settings/users" element={<Page><UserAdmin /></Page>} />
        <Route path="/spaces" element={<Page><SpaceDirectory /></Page>} />
        <Route path="/spaces/:key" element={<Page><SpaceHome /></Page>} />
        <Route path="/settings/spaces" element={<Page><SpacesAdmin /></Page>} />
        <Route path="/spaces/:key/settings" element={<Page><SpaceSettings /></Page>} />
        <Route path="/spaces/:key/settings/:page" element={<Page><SpaceSettings /></Page>} />
        <Route path="/settings/statuses" element={<Page><StatusAdmin /></Page>} />
        <Route path="/settings/custom-fields" element={<Page><CustomFieldsPage /></Page>} />
        <Route path="/settings/workflows" element={<Page><WorkflowList /></Page>} />
        <Route path="/settings/workflows/:id" element={<Page><WorkflowEditor /></Page>} />
        <Route path="/browse/:key" element={<Page><WorkItemPage /></Page>} />
        <Route path="/spaces/:key/boards/:id/settings" element={<Page><BoardSettingsPage /></Page>} />
        <Route path="/spaces/:key/boards/:id/settings/:section" element={<Page><BoardSettingsPage /></Page>} />
        <Route path="/spaces/:key/boards/:id/*" element={<Page><BoardPage /></Page>} />
        <Route path="/settings/time-tracking" element={<Page><TimeTrackingSettings /></Page>} />
        <Route path="/timesheet" element={<Page><Timesheet /></Page>} />
        <Route path="/settings/groups" element={<Page><GroupList /></Page>} />
        <Route path="/settings/groups/:id" element={<Page><GroupPage /></Page>} />
        <Route path="/dashboards" element={<Page><DashboardsPage /></Page>} />
        <Route path="/dashboards/:id" element={<Page><DashboardPage /></Page>} />
        <Route path="/filters" element={<Page><FiltersPage /></Page>} />
        <Route path="/search" element={<Page><SearchPage /></Page>} />
        <Route path="*" element={<PageState kind="notFound" />} />
      </Route>
    </Routes>
  );
}

export const App = AppRoutes;
