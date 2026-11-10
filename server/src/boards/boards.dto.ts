import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { DATE_ONLY, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';
import { BoardDisplayDto } from './board-settings.dto';
import { ItemPriorityDto, ItemStatusDto, ItemWorkTypeDto } from '../work-items/work-items.dto';

export const BOARD_TYPES = ['kanban', 'scrum'] as const;
export const COLUMN_MODES = ['simplified', 'advanced'] as const;

export class BoardColumnStatusDto extends ItemStatusDto {
  @ApiProperty({ type: Number, description: 'Work items in this status that the board filter lets through (not archived).' }) itemCount!: number;
}

export class BoardColumnDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, description: 'Stored as typed; the board shows it in upper case.' }) name!: string;
  @ApiProperty({ type: Number }) position!: number;
  @ApiProperty({ type: [BoardColumnStatusDto] }) statuses!: BoardColumnStatusDto[];
  @ApiProperty({ type: Number, nullable: true }) minItems!: number | null;
  @ApiProperty({ type: Number, nullable: true }) maxItems!: number | null;
  @ApiProperty({ type: Boolean, description: 'The last column counts as complete for the board (WF-11, P-07).' }) isLast!: boolean;
}

export class HiddenStatusDto extends BoardColumnStatusDto {}

export class SavedFilterRefDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
}

export const WARNING_CODES = ['last_column_empty', 'last_column_not_final', 'final_not_in_last', 'items_leave_board', 'sprint_items_leave_board', 'last_column_changed'] as const;

export class ColumnWarningDto {
  @ApiProperty({ enum: WARNING_CODES, enumName: 'ColumnWarningCode' }) code!: (typeof WARNING_CODES)[number];
  @ApiProperty({ type: String, description: 'The sentence to show, from the API (configure-columns.md section 5). A warning never blocks the save (P-07, PO).' }) message!: string;
  @ApiProperty({ type: String, nullable: true }) columnName!: string | null;
  @ApiProperty({ type: String, nullable: true }) statusName!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Work items affected, where that makes sense.' }) count!: number | null;
}

export class BoardDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: BOARD_TYPES, enumName: 'BoardType' }) type!: 'kanban' | 'scrum';
  @ApiProperty({ type: String, example: 'PTB' }) spaceKey!: string;
  @ApiProperty({ type: String, description: 'Query text from the Phase 1 subset: space, type, status, assignee, labels, AND, ORDER BY Rank.' }) filterQuery!: string;
  @ApiProperty({ type: SavedFilterRefDto, nullable: true, description: 'Set when the board follows a saved filter: filterQuery then shows that filter\'s query, live, and the board keeps its own order (search.md 4.5).' }) savedFilter!: SavedFilterRefDto | null;
  @ApiProperty({ enum: COLUMN_MODES, enumName: 'ColumnMode' }) columnMode!: 'simplified' | 'advanced';
  @ApiProperty({ type: Boolean, description: 'Kanban only (KB-04): the first column leaves the board for a Backlog tab.' }) kanbanBacklog!: boolean;
  @ApiProperty({ type: Number, description: 'Kanban only (KB-06): hide final-status items this many days after they were resolved.' }) doneHideDays!: number;
  @ApiProperty({ type: [BoardColumnDto] }) columns!: BoardColumnDto[];
  @ApiProperty({ type: [HiddenStatusDto], description: 'Statuses of the space\'s workflows that no column holds; their items are off the board (WF-07).' }) hiddenStatuses!: HiddenStatusDto[];
  @ApiProperty({ type: Boolean, description: 'Administer space: create, release, delete.' }) canAdminister!: boolean;
  @ApiProperty({ type: Boolean, description: 'Administer space or board administrator: settings and Configure columns (SC-18).' }) canConfigure!: boolean;
  @ApiProperty({ type: [ColumnWarningDto], description: 'Filled by PUT /boards/{id}/columns and its preview: what the change does that the admin should know (items leaving the board, what counts as complete). Empty on reads.' }) warnings!: ColumnWarningDto[];
  @ApiProperty({ type: String, format: 'date-time', description: 'Pass back as expectedUpdatedAt when saving columns, to detect another admin\'s publish.' }) updatedAt!: string;
}

export class CreateBoardDto {
  @ApiProperty({ enum: BOARD_TYPES, enumName: 'BoardType', description: 'Kanban or Scrum.' }) @IsEnum(BOARD_TYPES) type!: 'kanban' | 'scrum';
  @ApiProperty({ type: String, minLength: 1, maxLength: 60 }) @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000, description: 'Null or omitted: all work items of the space. 400 INVALID_FILTER with line and column otherwise.' })
  @IsOptional() @IsString() @Length(1, 2000) filterQuery?: string | null;
  @ApiPropertyOptional({ type: Number, description: 'Follow a saved filter the caller can see instead of a filter query (search.md 4.5).' }) @OmitOnly() @IsInt() savedFilterId?: number;
}

export class UpdateBoardDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 60 }) @OmitOnly() @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000, description: 'Null: all work items of the space.' }) @IsOptional() @IsString() @Length(1, 2000) filterQuery?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Follow a saved filter (the query is then the filter\'s), or null to stop following and keep the current query.' }) @IsOptional() @IsInt() savedFilterId?: number | null;
  @ApiPropertyOptional({ type: Boolean, description: 'Kanban only.' }) @OmitOnly() @IsBoolean() kanbanBacklog?: boolean;
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 365, description: 'Kanban only.' }) @OmitOnly() @IsInt() @Min(1) @Max(365) doneHideDays?: number;
  @ApiPropertyOptional({ enum: COLUMN_MODES, enumName: 'ColumnMode', description: '409 COLUMN_HOLDS_SEVERAL_STATUSES when switching to simplified while a column holds several.' }) @OmitOnly() @IsEnum(COLUMN_MODES) columnMode?: 'simplified' | 'advanced';
}

export class NewStatusDto {
  @ApiPropertyOptional({ enum: ['todo', 'in_progress', 'done'], enumName: 'StatusCategory', default: 'in_progress', description: 'The category of the new status. It is never marked final here (the final flag is a site admin setting, P-21).' })
  @OmitOnly() @IsEnum(['todo', 'in_progress', 'done']) category?: 'todo' | 'in_progress' | 'done';
}

export class ColumnInputDto {
  @ApiPropertyOptional({ type: Number, description: 'An existing column to keep; omit for a new one. Columns left out are deleted and their statuses go to hidden.' }) @OmitOnly() @IsInt() id?: number;
  @ApiProperty({ type: String, minLength: 1, maxLength: 40 }) @Trim() @IsString() @Length(1, 40, { message: 'Column name must be 1 to 40 characters' }) name!: string;
  @ApiProperty({ type: [Number], description: 'Statuses of the space\'s workflows. A status sits in one column at most.' }) @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) statusIds!: number[];
  @ApiPropertyOptional({
    type: NewStatusDto,
    description:
      'On a new column (no id): also create a status named like the column, in this category, and put it in the column. Board administrators can do this. If a status of that name exists it is reused, unless another column of this layout holds it (409 STATUS_NAME_TAKEN). The status is added to the space\'s workflows through a copy the space owns; shared workflows are not edited.',
  })
  @OmitOnly() @ValidateNested() @Type(() => NewStatusDto) createStatus?: NewStatusDto;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0 }) @IsOptional() @IsInt() @Min(0) minItems?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0 }) @IsOptional() @IsInt() @Min(0) maxItems?: number | null;
}

export class SaveColumnsDto {
  @ApiProperty({ type: [ColumnInputDto], description: 'The whole layout, in order. At least one column.' }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ColumnInputDto) columns!: ColumnInputDto[];
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'The board\'s updatedAt when the editor opened; 409 BOARD_CHANGED if it moved on (configure-columns.md section 6).' }) @OmitOnly() @IsString() expectedUpdatedAt?: string;
}

// ---------- Board data ----------

export class CardEpicDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) name!: string;
}

export class BoardCardDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: ItemPriorityDto, nullable: true }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: [String] }) labels!: string[];
  @ApiProperty({ type: CardEpicDto, nullable: true, description: 'For a standard item its epic; for a sub-task its parent\'s epic.' }) epic!: CardEpicDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'Set on sub-tasks (parent key shown before the key).' }) parentKey!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Parent summary, for the Sub-task grouping.' }) parentSummary!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-30' }) dueDate!: string | null;
  @ApiProperty({ type: Boolean }) flagged!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'Story points (Scrum cards).' }) storyPoints!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Minutes.' }) originalEstimateMinutes!: number | null;
  @ApiProperty({ type: String, description: 'Sorts in byte order; rank within the whole space.' }) rank!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) reporter!: UserSummaryDto | null;
  @ApiProperty({ type: [String], description: 'Component names, for the card layout.' }) components!: string[];
  @ApiProperty({ type: [String], description: 'Fix version names, for the card layout.' }) fixVersions!: string[];
  @ApiProperty({ type: Number, nullable: true, description: 'Index into display.swimlaneNames when swimlanes are by queries; null is "Everything else". Set on board data and planning rows.' }) swimlane!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Index into display.colorRules when colouring by queries; null for no match.' }) colorRule!: number | null;
  @ApiProperty({ type: [Number], description: 'Indexes into display.quickFilters that this card matches.' }) quickFilters!: number[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string', nullable: true }, description: 'Custom fields chosen in the card layout (cf:{id}), by field id, as text; and under the key estimate the board\'s custom estimate field when it has one. Fields with no value are left out.' }) custom!: Record<string, string | null>;
}

export class BoardDataColumnDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: [ItemStatusDto] }) statuses!: ItemStatusDto[];
  @ApiProperty({ type: Number, nullable: true }) minItems!: number | null;
  @ApiProperty({ type: Number, nullable: true }) maxItems!: number | null;
  @ApiProperty({ type: Boolean }) isLast!: boolean;
  @ApiProperty({ type: Number, description: 'Cards in the column after board filter and sub-filter (before toolbar filters). WIP limits compare against this.' }) count!: number;
  @ApiProperty({ type: Boolean, description: 'True when cards holds only the first 500 by rank.' }) truncated!: boolean;
  @ApiProperty({ type: [BoardCardDto], description: 'In rank order.' }) cards!: BoardCardDto[];
}

export class SprintRefDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) goal!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-02' }) startDate!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-06' }) endDate!: string | null;
}

export class BoardDataQueryDto {
  @ApiPropertyOptional({ type: Number, description: 'Scrum: which active sprint to show when several are active; defaults to the first started.' })
  @IsOptional() @Type(() => Number) @IsInt() sprintId?: number;
}

export class BoardDataDto {
  @ApiProperty({ type: Number }) boardId!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: BOARD_TYPES, enumName: 'BoardType' }) type!: 'kanban' | 'scrum';
  @ApiProperty({ type: [BoardDataColumnDto], description: 'With the Kanban backlog on, the first column is left out (see the backlog endpoint).' }) columns!: BoardDataColumnDto[];
  @ApiProperty({ type: SprintRefDto, nullable: true, description: 'Scrum: the sprint shown. Null when none is active (show the empty state), and always null on Kanban.' }) sprint!: SprintRefDto | null;
  @ApiProperty({ type: [SprintRefDto], description: 'Scrum: every active sprint of this board, for the selector (SC-09). Empty on Kanban.' }) activeSprints!: SprintRefDto[];
  @ApiProperty({ type: Number, description: 'Work items in hidden statuses, for Administer space holders ("{n} work items in hidden statuses"); 0 for others.' }) hiddenStatusItemCount!: number;
  @ApiProperty({ type: Boolean, description: 'Whether the caller may drag, create and flag (Edit work items and Transition).' }) canEdit!: boolean;
  @ApiProperty({ type: Boolean }) canAdminister!: boolean;
  @ApiProperty({ type: Boolean, description: 'The caller holds Manage sprints in this board\'s space (and it is writable): show Start, Complete and the sprint menu.' }) canManageSprints!: boolean;
  @ApiProperty({ type: BoardDisplayDto, description: 'Swimlanes, colours, quick filters and extra card fields (SC-19).' }) display!: BoardDisplayDto;
  @ApiProperty({ type: String, format: 'date-time' }) generatedAt!: string;
}

export class BacklogDto {
  @ApiProperty({ type: Number, description: 'The board\'s own first remaining column; null if the backlog column is the only one.', nullable: true }) boardColumnId!: number | null;
  @ApiProperty({ type: String, nullable: true }) boardColumnName!: string | null;
  @ApiProperty({ type: [BoardCardDto], description: 'Items in the board\'s first remaining column, read-only order. Up to 200.' }) boardItems!: BoardCardDto[];
  @ApiProperty({ type: Number }) boardItemCount!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'The first status of that column: dragging a backlog item onto the board is a transition to it.' }) moveToStatusId!: number | null;
  @ApiProperty({ type: String }) backlogColumnName!: string;
  @ApiProperty({ type: [BoardCardDto], description: 'The backlog, ranked. Paged.' }) items!: BoardCardDto[];
  @ApiProperty({ type: Number }) backlogCount!: number;
  @ApiProperty({ type: String, nullable: true }) nextCursor!: string | null;
  @ApiProperty({ type: Boolean }) canEdit!: boolean;
  @ApiProperty({ type: BoardDisplayDto, description: 'Card layout for the backlog page (SC-19). Cards carry custom values for it.' }) display!: BoardDisplayDto;
}

export class BacklogQueryDto extends PageQueryDto {}

export class RankDto {
  @ApiPropertyOptional({ type: String, example: 'PTB-4', description: 'Put the item directly after this one.' }) @OmitOnly() @Matches(/^[A-Za-z]{2,10}-\d{1,9}$/) afterKey?: string;
  @ApiPropertyOptional({ type: String, example: 'PTB-5', description: 'Put the item directly before this one. Give one or both; with neither, the item goes first.' }) @OmitOnly() @Matches(/^[A-Za-z]{2,10}-\d{1,9}$/) beforeKey?: string;
}

// ---------- Release ----------

export class ReleaseItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
}

export class ReleasePreviewDto {
  @ApiProperty({ type: String }) columnName!: string;
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({ type: [ReleaseItemDto], description: 'Up to 50.' }) items!: ReleaseItemDto[];
}

export class ReleaseDto {
  @ApiPropertyOptional({ type: Number, description: 'An unreleased version of the space. Give this or name.' }) @OmitOnly() @IsInt() versionId?: number;
  @ApiPropertyOptional({ type: String, maxLength: 80, description: 'A new version. 409 NAME_TAKEN if one exists.' }) @OmitOnly() @Trim() @IsString() @Length(1, 80) name?: string;
  @ApiPropertyOptional({ type: String, example: '2026-11-02', description: 'Defaults to today.' }) @OmitOnly() @Matches(DATE_ONLY) releaseDate?: string;
  @ApiPropertyOptional({ type: String, maxLength: 2000 }) @OmitOnly() @IsString() @Length(0, 2000) description?: string;
}

export class ReleaseResultDto {
  @ApiProperty({ type: Number }) versionId!: number;
  @ApiProperty({ type: String }) versionName!: string;
  @ApiProperty({ type: Number }) released!: number;
}

export class ColumnPreviewDto {
  @ApiProperty({ type: [ColumnWarningDto] }) warnings!: ColumnWarningDto[];
}
