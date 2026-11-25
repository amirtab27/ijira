import { Navigate, Route, Routes } from 'react-router-dom';
import type { Board } from '../board/data';
import { boardUrl } from '../board/data';
import { AverageAgePage, ControlChartPage, CreatedVsResolvedPage, CumulativeFlowPage, PieChartPage, TimeTrackingPage, WorkloadPage } from './GeneralReports';
import { ReportsHome } from './ReportsHome';
import { BurnPage, CompletedSprintsPage, SprintReportPage, VelocityPage } from './ScrumReports';
import { EpicBurndownPage, ReleaseBurndownPage, VersionReportPage } from './ScopeReports';

/** /spaces/KEY/boards/ID/reports and the report pages below it. Scrum reports on a Kanban board go back to the home, silently (reports-tab.md 2.4). */
export function ReportsRoutes({ board }: { board: Board }) {
  const scrum = board.type === 'scrum';
  const home = `${boardUrl(board.spaceKey, board.id)}/reports`;
  const only = (el: JSX.Element) => (scrum ? el : <Navigate to={home} replace />);
  return (
    <Routes>
      <Route index element={<ReportsHome board={board} />} />
      <Route path="burndown" element={only(<BurnPage board={board} kind="burndown" />)} />
      <Route path="burnup" element={only(<BurnPage board={board} kind="burnup" />)} />
      <Route path="sprint-report" element={only(<SprintReportPage board={board} />)} />
      <Route path="velocity" element={only(<VelocityPage board={board} />)} />
      <Route path="completed-sprints" element={only(<CompletedSprintsPage board={board} />)} />
      <Route path="epic-burndown" element={only(<EpicBurndownPage board={board} />)} />
      <Route path="release-burndown" element={only(<ReleaseBurndownPage board={board} />)} />
      <Route path="version-report" element={only(<VersionReportPage board={board} />)} />
      <Route path="cumulative-flow" element={<CumulativeFlowPage board={board} />} />
      <Route path="control-chart" element={<ControlChartPage board={board} />} />
      <Route path="created-vs-resolved" element={<CreatedVsResolvedPage board={board} />} />
      <Route path="average-age" element={<AverageAgePage board={board} />} />
      <Route path="time-tracking" element={<TimeTrackingPage board={board} />} />
      <Route path="user-workload" element={<WorkloadPage board={board} />} />
      <Route path="pie-chart" element={<PieChartPage board={board} />} />
      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  );
}
