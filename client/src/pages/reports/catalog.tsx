import { ChartArea, ChartColumn, ChartLine, ChartPie, ChartScatter, Clock, History, ListChecks, Package, Tags, Timer, TrendingDown, TrendingUp, Users, Zap, type LucideIcon } from 'lucide-react';
import { t, type StringKey } from '../../i18n';

export interface ReportDef { id: string; route: string; group: 'sprint' | 'epics' | 'flow' | 'work'; icon: LucideIcon; scrumOnly: boolean }

/** Report order is the table's (reports-tab.md 2.2). */
export const REPORTS: ReportDef[] = [
  { id: 'burndown', route: 'burndown', group: 'sprint', icon: TrendingDown, scrumOnly: true },
  { id: 'burnup', route: 'burnup', group: 'sprint', icon: TrendingUp, scrumOnly: true },
  { id: 'sprint-report', route: 'sprint-report', group: 'sprint', icon: ListChecks, scrumOnly: true },
  { id: 'velocity', route: 'velocity', group: 'sprint', icon: ChartColumn, scrumOnly: true },
  { id: 'completed-sprints', route: 'completed-sprints', group: 'sprint', icon: History, scrumOnly: true },
  { id: 'epic-burndown', route: 'epic-burndown', group: 'epics', icon: Zap, scrumOnly: true },
  { id: 'release-burndown', route: 'release-burndown', group: 'epics', icon: Package, scrumOnly: true },
  { id: 'version-report', route: 'version-report', group: 'epics', icon: Tags, scrumOnly: true },
  { id: 'cumulative-flow', route: 'cumulative-flow', group: 'flow', icon: ChartArea, scrumOnly: false },
  { id: 'control-chart', route: 'control-chart', group: 'flow', icon: ChartScatter, scrumOnly: false },
  { id: 'created-vs-resolved', route: 'created-vs-resolved', group: 'flow', icon: ChartLine, scrumOnly: false },
  { id: 'average-age', route: 'average-age', group: 'flow', icon: Timer, scrumOnly: false },
  { id: 'time-tracking', route: 'time-tracking', group: 'work', icon: Clock, scrumOnly: false },
  { id: 'user-workload', route: 'user-workload', group: 'work', icon: Users, scrumOnly: false },
  { id: 'pie-chart', route: 'pie-chart', group: 'work', icon: ChartPie, scrumOnly: false },
];
export const GROUPS: Array<ReportDef['group']> = ['sprint', 'epics', 'flow', 'work'];
export const reportName = (id: string): string => t(`reports.name_${id.replace(/-/g, '_')}` as StringKey);
export const reportText = (id: string): string => t(`reports.desc_${id.replace(/-/g, '_')}` as StringKey);
export const offered = (scrum: boolean): ReportDef[] => REPORTS.filter((r) => scrum || !r.scrumOnly);
