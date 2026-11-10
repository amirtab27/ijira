import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Spinner } from './components';
import { NewPassword } from './pages/NewPassword';
import { SignIn } from './pages/SignIn';
import { ForYou } from './pages/forYou/ForYou';
import { Profile } from './pages/profile/Profile';
import { UserAdmin } from './pages/users/UserAdmin';
import { SpacesAdmin } from './pages/spaces/SpacesAdmin';
import { SpaceSettings } from './pages/spaces/settings/SpaceSettings';
import { SpaceDirectory } from './pages/spaces/SpaceDirectory';
import { SpaceHome } from './pages/spaces/SpaceHome';
import { StatusAdmin } from './pages/workflows/StatusAdmin';
import { CustomFieldsPage } from './pages/customFields/CustomFieldsPage';
import { WorkflowEditor } from './pages/workflows/WorkflowEditor';
import { WorkflowList } from './pages/workflows/WorkflowList';
import { WorkItemPage } from './pages/workItem/WorkItemPage';
import { BoardPage } from './pages/board/BoardPage';
import { BoardSettingsPage } from './pages/board/BoardSettingsPage';
import { TimeTrackingSettings } from './pages/time/TimeTrackingSettings';
import { Timesheet } from './pages/time/Timesheet';
import { GroupList, GroupPage } from './pages/groups/Groups';
import { FiltersPage } from './pages/search/FiltersPage';
import { SearchPage } from './pages/search/SearchPage';
import { PageState } from './shell/PageState';
import { SignedInShell } from './shell/Shell';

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
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings/users" element={<UserAdmin />} />
        <Route path="/spaces" element={<SpaceDirectory />} />
        <Route path="/spaces/:key" element={<SpaceHome />} />
        <Route path="/settings/spaces" element={<SpacesAdmin />} />
        <Route path="/spaces/:key/settings" element={<SpaceSettings />} />
        <Route path="/spaces/:key/settings/:page" element={<SpaceSettings />} />
        <Route path="/settings/statuses" element={<StatusAdmin />} />
        <Route path="/settings/custom-fields" element={<CustomFieldsPage />} />
        <Route path="/settings/workflows" element={<WorkflowList />} />
        <Route path="/settings/workflows/:id" element={<WorkflowEditor />} />
        <Route path="/browse/:key" element={<WorkItemPage />} />
        <Route path="/spaces/:key/boards/:id/settings" element={<BoardSettingsPage />} />
        <Route path="/spaces/:key/boards/:id/settings/:section" element={<BoardSettingsPage />} />
        <Route path="/spaces/:key/boards/:id/*" element={<BoardPage />} />
        <Route path="/settings/time-tracking" element={<TimeTrackingSettings />} />
        <Route path="/timesheet" element={<Timesheet />} />
        <Route path="/settings/groups" element={<GroupList />} />
        <Route path="/settings/groups/:id" element={<GroupPage />} />
        <Route path="/filters" element={<FiltersPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="*" element={<PageState kind="notFound" />} />
      </Route>
    </Routes>
  );
}

export const App = AppRoutes;
