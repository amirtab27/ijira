import { ApiExtraModels, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { IsEnum } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';
import { ItemPriorityDto, ItemStatusDto, ItemWorkTypeDto } from '../work-items/work-items.dto';

export class SearchQueryDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 200, example: 'ptb-60' }) @IsString() @Length(1, 200) q!: string;
}

export class ItemHitDto {
  @ApiProperty({ type: String, example: 'PTB-60' }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
}

export class SpaceHitDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, description: 'Lucide icon.' }) icon!: string;
}

export class BoardHitDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: ['kanban', 'scrum'], enumName: 'BoardType' }) type!: 'kanban' | 'scrum';
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
}

/** P-45: name, email and time zone, no more. */
export class PersonHitDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) displayName!: string;
  @ApiProperty({ type: String }) email!: string;
  @ApiProperty({ type: String, example: 'Europe/London' }) timeZone!: string;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
  @ApiProperty({ type: String }) initials!: string;
}

export class SearchResultDto {
  @ApiProperty({ type: ItemHitDto, nullable: true, description: 'When the text is a key such as PTB-60 (any case, or an old key) and the caller can see that item: the "Go to PTB-60" row. Null otherwise, with no hint that a hidden key exists (P-14).' }) keyJump!: ItemHitDto | null;
  @ApiProperty({ type: [ItemHitDto], description: 'Up to 6. Matches key, summary and description; recently viewed matches first (SE-01), then relevance. The key-jump item is not repeated.' }) items!: ItemHitDto[];
  @ApiProperty({ type: [SpaceHitDto], description: 'Up to 3.' }) spaces!: SpaceHitDto[];
  @ApiProperty({ type: [BoardHitDto], description: 'Up to 3.' }) boards!: BoardHitDto[];
  @ApiProperty({ type: [PersonHitDto], description: 'Up to 3 active people (P-45).' }) people!: PersonHitDto[];
}

// ---------- For you (NV-03) ----------

export class ForYouItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto, description: 'Colour by category only (P-07); isFinal drives the overdue rule (P-17).' }) status!: ItemStatusDto;
  @ApiProperty({ type: ItemPriorityDto, nullable: true }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-30' }) dueDate!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Recent tab only.' }) viewedAt!: string | null;
}

export class ForYouListDto extends PageInfoDto {
  @ApiProperty({ type: [ForYouItemDto] }) items!: ForYouItemDto[];
}

export class ForYouQueryDto extends PageQueryDto {}

export class RecentBoardDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: ['kanban', 'scrum'], enumName: 'BoardType' }) type!: 'kanban' | 'scrum';
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: String, format: 'date-time' }) viewedAt!: string;
}

export class RecentBoardListDto {
  @ApiProperty({ type: [RecentBoardDto], description: 'Most recently opened first, up to 20. Opening a board with GET /boards/{id} records it.' }) items!: RecentBoardDto[];
}

// ---------- Space summary (U-SUM) ----------

export class SummaryTilesDto {
  @ApiProperty({ type: Number, description: 'In a final status and resolved in the last 7 x 24 hours (P-20).' }) completed!: number;
  @ApiProperty({ type: Number, description: 'Updated in the last 7 x 24 hours.' }) updated!: number;
  @ApiProperty({ type: Number, description: 'Created in the last 7 x 24 hours.' }) created!: number;
  @ApiProperty({ type: Number, description: 'Due today or in the next 6 days (the caller\'s time zone), not in a final status (P-48).' }) dueSoon!: number;
}

export class StatusBreakdownDto {
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: Number }) count!: number;
}
export class PriorityBreakdownDto {
  @ApiProperty({ type: ItemPriorityDto, nullable: true, description: 'Null is "No priority".' }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: Number }) count!: number;
}
export class WorkTypeBreakdownDto {
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: Number }) count!: number;
}
/** One person's open work in a space's Summary tab (not the Workload report; see reports.dto). */
export class SummaryWorkloadDto {
  @ApiProperty({ type: UserSummaryDto, nullable: true, description: 'Null is "Unassigned" (last).' }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: Number, description: 'Open work items: not in a final status.' }) count!: number;
}

export class SpaceSummaryDto {
  @ApiProperty({ type: Number, description: 'Work items in the space, archived and deleted excluded: the base of every percentage.' }) total!: number;
  @ApiProperty({ type: SummaryTilesDto }) tiles!: SummaryTilesDto;
  @ApiProperty({ type: [StatusBreakdownDto], description: 'Each status in use, by category (to do, in progress, done), then count.' }) statuses!: StatusBreakdownDto[];
  @ApiProperty({ type: [PriorityBreakdownDto], description: 'The space\'s priorities in order, then "No priority" when some items have none.' }) priorities!: PriorityBreakdownDto[];
  @ApiProperty({ type: [WorkTypeBreakdownDto], description: 'Count, high to low.' }) workTypes!: WorkTypeBreakdownDto[];
  @ApiProperty({ type: [SummaryWorkloadDto], description: 'Top 10 people by open items, "Unassigned" last.' }) workload!: SummaryWorkloadDto[];
  @ApiProperty({ type: Number, description: 'People beyond the top 10 ("Other ({n} people)").' }) otherPeople!: number;
  @ApiProperty({ type: Number, description: 'Open items held by those other people.' }) otherCount!: number;
}

export const ACTIVITY_KINDS = ['created', 'changed', 'commented'] as const;

export class ActivityDto {
  @ApiProperty({ enum: ACTIVITY_KINDS, enumName: 'ActivityKind' }) kind!: (typeof ACTIVITY_KINDS)[number];
  @ApiProperty({ type: UserSummaryDto, nullable: true }) actor!: UserSummaryDto | null;
  @ApiProperty({ type: String }) itemKey!: string;
  @ApiProperty({ type: String }) itemSummary!: string;
  @ApiProperty({ type: String, nullable: true, description: 'For changed: the history field, such as status or priority.' }) field!: string | null;
  @ApiProperty({ type: String, nullable: true }) newValue!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) at!: string;
}

export class ActivityListDto extends PageInfoDto {
  @ApiProperty({ type: [ActivityDto], description: 'Newest first.' }) items!: ActivityDto[];
}
export class ActivityQueryDto extends PageQueryDto {}

export class QuerySearchDto {
  @ApiPropertyOptional({ type: [Number], description: 'Custom fields to return as columns (up to 20).' }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsInt({ each: true }) customFieldIds?: number[];
  @ApiPropertyOptional({ type: String, maxLength: 5000, description: 'Query text; empty means every work item the caller can see. Give this or filterId.' }) @IsOptional() @IsString() @Length(0, 5000) query?: string;
  @ApiPropertyOptional({ type: Number, description: 'A saved filter the caller can see.' }) @IsOptional() @IsInt() filterId?: number;
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 50 }) @IsOptional() @IsInt() @Min(1) @Max(100) limit: number = 50;
  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100000, default: 0 }) @IsOptional() @IsInt() @Min(0) @Max(100000) offset: number = 0;
}

export class CustomCellDto {
  @ApiProperty({ nullable: true, description: 'The stored value, in the shape of a work item\'s custom field value.', example: null }) value!: unknown;
  @ApiProperty({ type: String, nullable: true, description: 'The value as text, ready to show.' }) display!: string | null;
}

@ApiExtraModels(CustomCellDto)
export class SearchRowDto extends ForYouItemDto {
  @ApiProperty({ type: 'object', additionalProperties: { $ref: '#/components/schemas/CustomCellDto' }, description: 'The custom fields asked for with customFieldIds, by field id; fields with no value are left out.' }) custom!: Record<string, CustomCellDto>;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) reporter!: UserSummaryDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'Resolution name.' }) resolution!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resolvedAt!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-02' }) startDate!: string | null;
  @ApiProperty({ type: [String] }) labels!: string[];
  @ApiProperty({ type: [String] }) components!: string[];
  @ApiProperty({ type: [String] }) fixVersions!: string[];
  @ApiProperty({ type: Number, nullable: true, description: 'Minutes.' }) originalEstimateMinutes!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Minutes.' }) remainingEstimateMinutes!: number | null;
  @ApiProperty({ type: Number, description: 'Minutes.' }) timeSpentMinutes!: number;
  @ApiProperty({ type: Number, nullable: true }) storyPoints!: number | null;
  @ApiProperty({ type: Boolean }) flagged!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Parent key, for sub-tasks and children of epics.' }) parentKey!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The open sprint, if any.' }) sprint!: string | null;
  @ApiProperty({ type: Boolean, description: 'The caller can edit fields of this item in place (Edit work items, space writable). Archived items never appear.' }) canEdit!: boolean;
  @ApiProperty({ type: Boolean, description: 'Change the assignee in place (Assign work items).' }) canAssign!: boolean;
  @ApiProperty({ type: Boolean, description: 'Change the status in place (Transition work items).' }) canTransition!: boolean;
  @ApiProperty({ type: Boolean, description: 'Delete (Delete work items); also decides whether bulk delete would skip it.' }) canDelete!: boolean;
}

export class QuerySearchResultDto {
  @ApiProperty({ type: Number, description: 'All matches, not just this page.' }) total!: number;
  @ApiProperty({ type: [SearchRowDto] }) items!: SearchRowDto[];
  @ApiProperty({ type: String, description: 'The query text that ran (a saved filter\'s, or what was sent).' }) query!: string;
}

export const EXPORT_COLUMNS = ['type', 'key', 'summary', 'description', 'space', 'assignee', 'reporter', 'priority', 'status', 'resolution', 'created', 'updated', 'resolved', 'due', 'start', 'labels', 'components', 'fixVersions', 'originalEstimate', 'remainingEstimate', 'timeSpent', 'storyPoints', 'sprint', 'parent', 'flagged'] as const;
export const MAX_EXPORT_ROWS = 10_000;

export class ExportRequestDto {
  @ApiPropertyOptional({ type: String, maxLength: 5000, description: 'Query text; empty means everything the caller can see. Give this or filterId.' }) @IsOptional() @IsString() @Length(0, 5000) query?: string;
  @ApiPropertyOptional({ type: Number, description: 'A saved filter the caller can see.' }) @IsOptional() @IsInt() filterId?: number;
  @ApiPropertyOptional({ enum: ['current', 'all'], default: 'current', description: 'current: the columns listed (or the default set); all: every standard field.' }) @IsOptional() @IsEnum(['current', 'all']) mode?: 'current' | 'all';
  @ApiPropertyOptional({ type: [String], description: 'For current: the columns, in order: any of type, key, summary, description, space, assignee, reporter, priority, status, resolution, created, updated, resolved, due, start, labels, components, fixVersions, originalEstimate, remainingEstimate, timeSpent, storyPoints, sprint, parent, flagged, or a custom field as "cf:{id}". Default: type, key, summary, assignee, reporter, priority, status, resolution, created, updated, due.' })
  @IsOptional() @IsArray() @ArrayMaxSize(60) @Matches(new RegExp(`^(${EXPORT_COLUMNS.join('|')}|cf:\\d+)$`), { each: true, message: 'unknown column' }) columns?: string[];
  @ApiPropertyOptional({ type: String, maxLength: 80, description: 'Used in the file name: {name}-{date}.csv. Default "search".' }) @IsOptional() @IsString() @Length(1, 80) name?: string;
}
