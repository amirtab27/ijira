import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { DATE_ONLY, IsEnum } from '../common/dto-helpers';

export const REPORT_UNITS = ['items', 'points', 'minutes'] as const;
export const GROUP_BY = ['day', 'week', 'month'] as const;
export const PIE_FIELDS = ['status', 'statusCategory', 'assignee', 'reporter', 'priority', 'workType', 'component', 'fixVersion', 'label', 'resolution', 'epic', 'customField'] as const;

/** Shared by every report. */
export class ReportMetaDto {
  @ApiProperty({ type: Number }) boardId!: number;
  @ApiProperty({ enum: ['original_estimate', 'story_points', 'issue_count', 'custom_field'], description: 'The board\'s estimation statistic (SC-20) that the figures follow (P-71).' }) statistic!: string;
  @ApiProperty({ enum: REPORT_UNITS, enumName: 'ReportUnit', description: 'items for issue count, points for story points and numeric custom fields, minutes for the original time estimate.' }) unit!: (typeof REPORT_UNITS)[number];
  @ApiProperty({ type: String, example: 'Europe/Berlin', description: 'Days are the viewer\'s local days.' }) timeZone!: string;
  @ApiProperty({ type: String, format: 'date-time' }) generatedAt!: string;
  @ApiProperty({ type: String, description: 'The board the figures are about; empty for a dashboard gadget fed by a saved filter.' }) boardName!: string;
  @ApiProperty({ type: Boolean, description: 'True when the figures cover only this board\'s items (its filter), which is every board report. Versions are space-wide, so a version report shows only the version\'s items on this board (see hiddenByBoardFilter).' }) boardItemsOnly!: boolean;
  @ApiProperty({ type: Boolean, description: 'The board\'s last column holds a status that is not final. Reports count done as a final status (P-70), so such a board needs the information banner: "{status} is in the last column but isn\'t final, so its work items aren\'t counted as done in reports." The sprint report and Complete sprint follow the last column instead (WF-11).' }) lastColumnNotFinal!: boolean;
  @ApiProperty({ type: [String], description: 'Names of the non-final statuses in the last column, for the banner text. Empty when lastColumnNotFinal is false.' }) lastColumnNonFinalStatuses!: string[];
  @ApiProperty({ type: Number, nullable: true, description: 'Version reports only: how many items carry the version but are left out because the board\'s filter does not show them ("Showing work items on {boardName} only."). Null on every other report.' }) hiddenByBoardFilter!: number | null;
  @ApiProperty({ type: [String], description: 'Things the history could not answer exactly, in words. Empty when every figure is exact. Never silently approximated.' }) warnings!: string[];
}

export class ReportSprintDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) goal!: string | null;
  @ApiProperty({ enum: ['future', 'active', 'closed'], enumName: 'SprintState' }) state!: string;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-02' }) startDate!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-06' }) endDate!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'The moment Start was pressed; scope added after it is a scope change.' }) startedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: string | null;
}

export class SprintPointDto {
  @ApiProperty({ type: String, example: '2026-11-04' }) date!: string;
  @ApiProperty({ type: Boolean, description: 'A working day of the board (SC-21). The ideal line only falls on these.' }) working!: boolean;
  @ApiProperty({ type: Boolean, description: 'False for days after now (or after completion): the figures are null.' }) actual!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'Estimate in the sprint at the end of the day.' }) scope!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Estimate of items in a final status at the end of the day (P-70).' }) completed!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'scope minus completed.' }) remaining!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Ideal remaining at the end of the day; only working days make it fall. Null when the series has no ideal.' }) ideal!: number | null;
  @ApiProperty({ type: Number, description: 'Estimate added to the sprint during the day, including increases to the estimate of work already in it (P-75).' }) addedEstimate!: number;
  @ApiProperty({ type: Number, description: 'Estimate removed from the sprint during the day, including decreases to the estimate of work that stayed.' }) removedEstimate!: number;
  @ApiProperty({ type: [String], description: 'Items in the sprint and not done at the end of the day (drill-through).' }) remainingKeys!: string[];
  @ApiProperty({ type: [String], description: 'Items in a final status at the end of the day.' }) completedKeys!: string[];
  @ApiProperty({ type: [String], description: 'Items added during the day.' }) addedKeys!: string[];
  @ApiProperty({ type: [String], description: 'Items removed during the day.' }) removedKeys!: string[];
}

export class UnestimatedDto {
  @ApiProperty({ type: Number, description: 'Work items in the sprint (now, or at completion) with no value for the board\'s estimation statistic. They count as 0. Always 0 when the statistic is issue count.' }) count!: number;
  @ApiProperty({ type: [String], description: 'Their keys, for the "Show them" link.' }) keys!: string[];
}

export class SprintSeriesDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: ReportSprintDto }) sprint!: ReportSprintDto;
  @ApiProperty({ type: Number, description: 'Estimate in the sprint at the moment it started.' }) committed!: number;
  @ApiProperty({ type: [String], description: 'The items committed at the start.' }) committedKeys!: string[];
  @ApiProperty({ type: UnestimatedDto, description: 'For the banner "{n} work items have no {statistic} and count as 0" (charts.md section 3).' }) unestimated!: UnestimatedDto;
  @ApiProperty({ type: [SprintPointDto], description: 'One point per calendar day from the start date to the later of the end date and the completion day.' }) points!: SprintPointDto[];
}

export class ReportItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: String }) statusName!: string;
  @ApiProperty({ type: Boolean, description: 'In a final status at the end of the sprint (P-70).' }) done!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'Estimate when the sprint started; null if it was not in the sprint then.' }) estimateAtStart!: number | null;
  @ApiProperty({ type: Number, description: 'Estimate at the end of the report period.' }) estimateAtEnd!: number;
  @ApiProperty({ type: Boolean, description: 'Added after the sprint started.' }) addedAfterStart!: boolean;
}

export class SprintTotalDto {
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({ type: Number }) estimate!: number;
}

export class SprintReportDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: ReportSprintDto }) sprint!: ReportSprintDto;
  @ApiProperty({ type: SprintTotalDto, description: 'In the sprint when it started.' }) committed!: SprintTotalDto;
  @ApiProperty({ type: SprintTotalDto, description: 'Added after it started.' }) added!: SprintTotalDto;
  @ApiProperty({ type: SprintTotalDto, description: 'In the sprint at the end and in a final status.' }) completed!: SprintTotalDto;
  @ApiProperty({ type: SprintTotalDto, description: 'In the sprint at the end and not done: moved on at completion, or still open.' }) notCompleted!: SprintTotalDto;
  @ApiProperty({ type: SprintTotalDto, description: 'Taken out of the sprint before the end.' }) removed!: SprintTotalDto;
  @ApiProperty({ type: [ReportItemDto] }) completedItems!: ReportItemDto[];
  @ApiProperty({ type: [ReportItemDto] }) notCompletedItems!: ReportItemDto[];
  @ApiProperty({ type: [ReportItemDto] }) removedItems!: ReportItemDto[];
}

export class VelocitySprintDto {
  @ApiProperty({ type: Number }) sprintId!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) startDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) endDate!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: string | null;
  @ApiProperty({ type: Number, description: 'Estimate committed at the start.' }) committed!: number;
  @ApiProperty({ type: Number, description: 'Estimate completed by the end.' }) completed!: number;
  @ApiProperty({ type: [String] }) committedKeys!: string[];
  @ApiProperty({ type: [String] }) completedKeys!: string[];
}

export class VelocityDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [VelocitySprintDto], description: 'Closed sprints, oldest first.' }) sprints!: VelocitySprintDto[];
  @ApiProperty({ type: Number, description: 'Mean completed over the sprints listed.' }) averageCompleted!: number;
}

export class CompletedSprintDto extends ReportSprintDto {
  @ApiProperty({ type: Number }) committedCount!: number;
  @ApiProperty({ type: Number }) completedCount!: number;
  @ApiProperty({ type: Number }) notCompletedCount!: number;
  @ApiProperty({ type: Number }) completedEstimate!: number;
}

export class CompletedSprintListDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [CompletedSprintDto], description: 'Newest first (SC-17). Membership stays queryable through the sprint report.' }) items!: CompletedSprintDto[];
}

export class ScopePointDto {
  @ApiProperty({ type: String }) date!: string;
  @ApiProperty({ type: Boolean }) actual!: boolean;
  @ApiProperty({ type: Number, nullable: true }) scope!: number | null;
  @ApiProperty({ type: Number, nullable: true }) completed!: number | null;
  @ApiProperty({ type: Number, nullable: true }) remaining!: number | null;
  @ApiProperty({ type: Number }) addedEstimate!: number;
  @ApiProperty({ type: Number }) removedEstimate!: number;
  @ApiProperty({ type: [String] }) remainingKeys!: string[];
  @ApiProperty({ type: [String] }) completedKeys!: string[];
  @ApiProperty({ type: [String] }) addedKeys!: string[];
  @ApiProperty({ type: [String] }) removedKeys!: string[];
}

export class ScopeSubjectDto {
  @ApiProperty({ type: String, description: 'Epic key, or version name.' }) name!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Epic key; null for a version.' }) key!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Version id; null for an epic.' }) versionId!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'Version release date.' }) releaseDate!: string | null;
}

export class ScopeSprintDto {
  @ApiProperty({ type: Number }) sprintId!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: ['active', 'closed'] }) state!: string;
  @ApiProperty({ type: String, format: 'date-time', description: 'The state is as of this moment: completion for a closed sprint, now for the active one.' }) at!: string;
  @ApiProperty({ type: Number, description: 'Scope at that moment.' }) scope!: number;
  @ApiProperty({ type: Number }) completed!: number;
  @ApiProperty({ type: Number }) remaining!: number;
  @ApiProperty({ type: Number, description: 'Estimate that entered the scope during the sprint.' }) addedEstimate!: number;
  @ApiProperty({ type: Number, description: 'Estimate that reached a final status during the sprint.' }) doneEstimate!: number;
  @ApiProperty({ type: [String] }) addedKeys!: string[];
  @ApiProperty({ type: [String] }) doneKeys!: string[];
}

export class ScopeForecastDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Sprints still needed at the average pace; null without enough history (fewer than 3 closed sprints with work done on this subject).' }) sprintsNeeded!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Mean estimate done per sprint over the last 3 closed sprints with work done.' }) averageDonePerSprint!: number | null;
  @ApiProperty({ type: Number, description: 'How many sprints the average rests on (at most 3).' }) sprintsUsed!: number;
  @ApiProperty({ type: [Number], description: 'Remaining after each forecast sprint, up to 6, stopping at 0.' }) remainingColumns!: number[];
  @ApiProperty({ type: String, nullable: true, example: '2026-12-20', description: 'Versions only: the day Completed meets scope at the average daily pace of the last 28 days. Null when released, when nothing was completed in 28 days, or when nothing remains.' }) date!: string | null;
}

export class ScopeSeriesDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: ScopeSubjectDto }) subject!: ScopeSubjectDto;
  @ApiProperty({ type: [ScopePointDto], description: 'One point per day, oldest first. Done is a final status (P-70).' }) points!: ScopePointDto[];
  @ApiProperty({ type: [ScopeSprintDto], description: 'One entry per sprint of this board in which the work had a sprint, oldest first, up to the last 10: the state at the end of each (the sprint columns of the epic and release charts).' }) sprints!: ScopeSprintDto[];
  @ApiProperty({ type: ScopeForecastDto }) forecast!: ScopeForecastDto;
}

export class VersionItemDto extends ReportItemDto {
  @ApiProperty({ enum: ['todo', 'in_progress', 'done'] }) statusCategory!: string;
}

export class VersionReportDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: ScopeSubjectDto }) subject!: ScopeSubjectDto;
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: Number }) done!: number;
  @ApiProperty({ type: Number }) inProgress!: number;
  @ApiProperty({ type: Number }) todo!: number;
  @ApiProperty({ type: Number, description: 'Estimate of everything in the version now.' }) estimate!: number;
  @ApiProperty({ type: Number, description: 'Estimate of what is done.' }) doneEstimate!: number;
  @ApiProperty({ type: Number, description: 'Items with no estimate (they add nothing to the totals).' }) unestimated!: number;
  @ApiProperty({ type: Number, description: 'Done as a share of the estimate (items for issue count), 0 to 100.' }) percentDone!: number;
  @ApiProperty({ type: String, nullable: true, example: '2026-12-20', description: 'Forecast completion for an unreleased version: the day Completed meets scope at the average daily pace of the last 28 days. Null: "Not enough history to forecast".' }) forecastDate!: string | null;
  @ApiProperty({ type: [VersionItemDto], description: 'Every item in the version, up to 500.' }) items!: VersionItemDto[];
  @ApiProperty({ type: Boolean }) truncated!: boolean;
}

// ---------- General reports (RP-03) ----------

export class BucketKeysDto {
  @ApiProperty({ type: [String], description: 'Item keys, up to 500; see truncated.' }) keys!: string[];
  @ApiProperty({ type: Boolean }) truncated!: boolean;
}

export class FlowPointDto {
  @ApiProperty({ type: String }) date!: string;
  @ApiProperty({ type: [Number], description: 'Items per column at the end of the day, in the order of the columns list.' }) counts!: number[];
}

export class FlowColumnDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
}

export class FlowItemsDto {
  @ApiProperty({ type: String }) date!: string;
  @ApiProperty({ type: Number }) columnId!: number;
  @ApiProperty({ type: String }) columnName!: string;
  @ApiProperty({ type: Number, description: 'Work items in the column at the end of the day; equals the band\'s count in the cumulative flow.' }) count!: number;
  @ApiProperty({ type: [String], description: 'Their keys, up to 500, oldest first.' }) keys!: string[];
  @ApiProperty({ type: Boolean }) truncated!: boolean;
}

export class FlowItemsQueryDto {
  @ApiProperty({ type: String, example: '2026-11-04', description: 'A day in the last 366 days, not in the future.' }) @Matches(DATE_ONLY) date!: string;
  @ApiProperty({ type: Number, description: 'A column of the board, from the cumulative flow\'s columns.' }) @Type(() => Number) @IsInt() @Min(1) columnId!: number;
}

export class CumulativeFlowDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [FlowColumnDto], description: 'Board columns, first to last. Items in a status no column holds are not counted.' }) columns!: FlowColumnDto[];
  @ApiProperty({ type: [FlowPointDto] }) points!: FlowPointDto[];
}

export class ControlItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: String, format: 'date-time' }) resolvedAt!: string;
  @ApiProperty({ type: Number, description: 'Minutes from creation to resolution.' }) leadMinutes!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'Minutes from first entering an In progress status to resolution; null if it never did.' }) cycleMinutes!: number | null;
}

export class ControlChartDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [ControlItemDto], description: 'Items resolved in the period, oldest first, up to 1,000.' }) items!: ControlItemDto[];
  @ApiProperty({ type: Number, nullable: true, description: 'Mean cycle time in minutes.' }) meanCycleMinutes!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Median cycle time in minutes.' }) medianCycleMinutes!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Population standard deviation of cycle time in minutes.' }) stdDevCycleMinutes!: number | null;
  @ApiProperty({ type: Boolean }) truncated!: boolean;
}

export class CreatedResolvedPointDto {
  @ApiProperty({ type: String, description: 'First day of the group.' }) date!: string;
  @ApiProperty({ type: Number }) created!: number;
  @ApiProperty({ type: Number }) resolved!: number;
  @ApiProperty({ type: Number, description: 'Items created and still unresolved by the end of the group, from the start of the period.' }) unresolvedCreated!: number;
  @ApiProperty({ type: [String], description: 'Keys of items created in the group.' }) createdKeys!: string[];
  @ApiProperty({ type: [String], description: 'Keys of items resolved in the group.' }) resolvedKeys!: string[];
  @ApiProperty({ type: Boolean, description: 'A key list was cut at 500; count still holds the full number.' }) truncated!: boolean;
}

export class CreatedVsResolvedDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [CreatedResolvedPointDto] }) points!: CreatedResolvedPointDto[];
}

export class AverageAgePointDto {
  @ApiProperty({ type: String }) date!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Mean age in days of the items open at the end of the group; null when none were open.' }) averageDays!: number | null;
  @ApiProperty({ type: Number }) openCount!: number;
}

export class AverageAgeDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [AverageAgePointDto] }) points!: AverageAgePointDto[];
}

export class TimeTrackingItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: Number, nullable: true }) originalMinutes!: number | null;
  @ApiProperty({ type: Number, nullable: true }) remainingMinutes!: number | null;
  @ApiProperty({ type: Number, description: 'All time logged on the item.' }) spentMinutes!: number;
  @ApiProperty({ type: Number, description: 'Time logged within the period.' }) spentInPeriodMinutes!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'Spent divided by original; null without an original estimate.' }) accuracy!: number | null;
}

export class TimeTrackingDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [TimeTrackingItemDto], description: 'Items with time logged in the period, largest first, up to 200.' }) items!: TimeTrackingItemDto[];
  @ApiProperty({ type: Number }) totalSpentInPeriodMinutes!: number;
  @ApiProperty({ type: Number }) totalOriginalMinutes!: number;
  @ApiProperty({ type: Number }) totalRemainingMinutes!: number;
  @ApiProperty({ type: Boolean }) truncated!: boolean;
}

export class WorkloadRowDto extends BucketKeysDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Null for Unassigned.' }) userId!: number | null;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: Number }) openCount!: number;
  @ApiProperty({ type: Number, description: 'Remaining time in minutes.' }) remainingMinutes!: number;
  @ApiProperty({ type: Number }) originalMinutes!: number;
  @ApiProperty({ type: Number }) storyPoints!: number;
  @ApiProperty({ type: Number, description: 'Open items with no remaining estimate.' }) unestimated!: number;
}

export class WorkloadDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ type: [WorkloadRowDto], description: 'Open work (not in a final status) per assignee, busiest first.' }) rows!: WorkloadRowDto[];
}

export class PieSegmentDto extends BucketKeysDto {
  @ApiProperty({ type: String }) label!: string;
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({ type: String, nullable: true, description: 'A query-language filter for the segment inside the space, for when keys are truncated. The board\'s own filter is not part of it.' }) query!: string | null;
}

export class PieChartDto {
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ enum: PIE_FIELDS, enumName: 'PieField' }) by!: string;
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: [PieSegmentDto], description: 'In the natural order of the field, not by size: statuses in the board\'s column order, priorities and resolutions in their configured order, everything else A to Z, with the no-value segment ("Unassigned", "No priority", "No epic", "No resolution", "No component", "No fix version", "No labels", "No {custom field}") after the others. An item with several labels, components or versions counts in each.' }) segments!: PieSegmentDto[];
}

export class ReportEntryDto {
  @ApiProperty({ type: String, example: 'burndown' }) id!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: ['scrum', 'general'] }) group!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'A headline count for the summary view, where one applies.' }) count!: number | null;
}

export class AgentReportRowDto {
  @ApiProperty() sprint!: string;
  @ApiProperty() kind!: string;
  @ApiProperty() assignee!: string;
  @ApiProperty() team!: string;
  @ApiProperty() completed!: boolean;
  @ApiProperty({ type: Number, nullable: true }) cycle!: number | null;
  @ApiProperty({ type: Number, nullable: true }) lead!: number | null;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'number' } }) days!: Record<string, number>;
}

export class ReportSummaryDto {
  @ApiPropertyOptional({ type: [AgentReportRowDto] }) activity?: AgentReportRowDto[];
  @ApiProperty({ type: ReportMetaDto }) meta!: ReportMetaDto;
  @ApiProperty({ enum: ['scrum', 'kanban'] }) boardType!: string;
  @ApiProperty({ type: [ReportEntryDto], description: 'Reports this board offers: Scrum boards RP-02 and RP-03, Kanban RP-03 only (P-71).' }) reports!: ReportEntryDto[];
  @ApiProperty({ type: Number, description: 'Items on the board.' }) itemCount!: number;
  @ApiProperty({ type: Number }) openCount!: number;
  @ApiProperty({ type: Number }) doneCount!: number;
  @ApiProperty({ type: Number }) completedSprintCount!: number;
  @ApiProperty({ type: ReportSprintDto, nullable: true, description: 'The active sprint, Scrum only.' }) activeSprint!: ReportSprintDto | null;
}

// ---------- Queries ----------

export class SprintReportQueryDto {
  @ApiProperty({ type: Number }) @Type(() => Number) @IsInt() @Min(1) sprintId!: number;
}

export class VelocityQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 20, default: 7 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) limit?: number;
}

export class CompletedSprintsQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 20 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

export class EpicBurndownQueryDto {
  @ApiProperty({ type: String, example: 'PTB-1' }) @IsString() @Matches(/^[A-Za-z]{2,10}-\d{1,9}$/) epicKey!: string;
  @ApiPropertyOptional({ type: String, example: '2026-10-01', description: 'First day; default the epic\'s creation day, at most 366 days back.' }) @IsOptional() @Matches(DATE_ONLY) from?: string;
}

export class ReleaseQueryDto {
  @ApiProperty({ type: Number }) @Type(() => Number) @IsInt() @Min(1) versionId!: number;
  @ApiPropertyOptional({ type: String, example: '2026-10-01', description: 'First day; default the version\'s start date or its first item, at most 366 days back.' }) @IsOptional() @Matches(DATE_ONLY) from?: string;
}

export class WorkloadQueryDto {
  @ApiPropertyOptional({ type: Number, description: 'Scrum boards: only the open work in this sprint (its current members).' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) sprintId?: number;
}

export class PeriodQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 366, default: 30, description: 'Days back from today when from is not given.' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(366) days?: number;
  @ApiPropertyOptional({ type: String, example: '2026-10-01' }) @IsOptional() @Matches(DATE_ONLY) from?: string;
  @ApiPropertyOptional({ type: String, example: '2026-11-17', description: 'Default today.' }) @IsOptional() @Matches(DATE_ONLY) to?: string;
  @ApiPropertyOptional({ enum: GROUP_BY, enumName: 'ReportGroupBy', default: 'day' }) @IsOptional() @IsEnum(GROUP_BY) groupBy?: (typeof GROUP_BY)[number];
}

export class PieQueryDto {
  @ApiProperty({ enum: PIE_FIELDS, enumName: 'PieField' }) @IsEnum(PIE_FIELDS) by!: (typeof PIE_FIELDS)[number];
  @ApiPropertyOptional({ type: Number, description: 'Required for by=customField: a select, multiselect, checkbox, user, text, number or date custom field.' }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) customFieldId?: number;
  @ApiPropertyOptional({ enum: ['all', 'open'], default: 'all', description: 'open leaves out items in a final status.' }) @IsOptional() @IsEnum(['all', 'open']) scope?: 'all' | 'open';
}
