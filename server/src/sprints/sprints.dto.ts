import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { BoardDisplayDto } from '../boards/board-settings.dto';
import { BoardCardDto } from '../boards/boards.dto';
import { DATE_ONLY, IsEnum, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';
import { ItemStatusDto, ItemWorkTypeDto } from '../work-items/work-items.dto';

export const SPRINT_STATES = ['future', 'active', 'closed'] as const;
export const ESTIMATION = ['story_points', 'original_estimate', 'issue_count', 'custom_field'] as const;
const KEY = /^[A-Za-z]{2,10}-\d{1,9}$/;

export class SprintBoardRefDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
}

export class SprintDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) goal!: string | null;
  @ApiProperty({ enum: SPRINT_STATES, enumName: 'SprintState' }) state!: 'future' | 'active' | 'closed';
  @ApiProperty({ type: String, nullable: true, example: '2026-11-02' }) startDate!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-06' }) endDate!: string | null;
  @ApiProperty({ type: Number, description: 'Order among future sprints.' }) position!: number;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: string | null;
  @ApiProperty({ type: SprintBoardRefDto, description: 'The board that owns it: only that board edits, reorders or deletes it (P-51).' }) ownerBoard!: SprintBoardRefDto;
  @ApiProperty({ type: [SprintBoardRefDto], description: 'Other boards it is shared with (SC-07).' }) sharedWith!: SprintBoardRefDto[];
  @ApiProperty({ type: Number, description: 'Work items in it, sub-tasks included.' }) itemCount!: number;
  @ApiProperty({ type: Boolean, description: 'The caller holds Manage sprints on the owner board or a sharing board: Start and Complete (P-51).' }) canManage!: boolean;
  @ApiProperty({ type: Boolean, description: 'The caller holds Manage sprints in the owner board\'s space: Edit, reorder, delete, share.' }) canEdit!: boolean;
}

export class SprintListDto extends PageInfoDto {
  @ApiProperty({ type: [SprintDto] }) items!: SprintDto[];
}

export class SprintListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: SPRINT_STATES, enumName: 'SprintState' }) @IsOptional() @IsEnum(SPRINT_STATES) state?: 'future' | 'active' | 'closed';
}

export class CreateSprintDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 100, description: 'Defaults to the pattern, "PTB Sprint 4": one more than the highest number used in the space (A-11).' })
  @OmitOnly() @Trim() @IsString() @Length(1, 100, { message: 'Enter a sprint name.' }) name?: string;
}

export class UpdateSprintDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 100 }) @OmitOnly() @Trim() @IsString() @Length(1, 100, { message: 'Enter a sprint name.' }) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 }) @IsOptional() @IsString() @Length(0, 500) goal?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-11-02', description: 'Read-only on an active sprint.' }) @IsOptional() @Matches(DATE_ONLY) startDate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-11-06' }) @IsOptional() @Matches(DATE_ONLY) endDate?: string | null;
}

export class StartSprintDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 100 }) @OmitOnly() @Trim() @IsString() @Length(1, 100, { message: 'Enter a sprint name.' }) name?: string;
  @ApiProperty({ type: String, example: '2026-11-02' }) @Matches(DATE_ONLY) startDate!: string;
  @ApiProperty({ type: String, example: '2026-11-06', description: 'After the start date.' }) @Matches(DATE_ONLY) endDate!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 }) @IsOptional() @IsString() @Length(0, 500) goal?: string | null;
}

export class SprintPlacementDto {
  @ApiProperty({ enum: ['top', 'bottom'], description: 'Among future sprints.' }) @IsEnum(['top', 'bottom']) placement!: 'top' | 'bottom';
}

export class ShareSprintDto {
  @ApiProperty({ type: Number, description: 'A Scrum board to share the sprint with.' }) @IsInt() boardId!: number;
}

export class SprintEndQueryDto {
  @ApiProperty({ type: String, example: '2026-10-26' }) @Matches(DATE_ONLY) start!: string;
  @ApiProperty({ type: Number, minimum: 1, maximum: 4 }) @Type(() => Number) @IsInt() @Min(1) @Max(4) weeks!: number;
}

export class SprintEndDto {
  @ApiProperty({ type: String, example: '2026-10-30', description: 'The last working day of the n-th week by the board\'s working days (P-49).' }) endDate!: string;
}

// ---------- Completion (SC-15, SC-16) ----------

export class OpenSubtaskDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: String }) parentKey!: string;
}

export class SprintItemRefDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
}

export class CompletePreviewDto {
  @ApiProperty({ type: String, description: 'The completing board\'s last column: only items in it count as complete (P-07, SC-16).' }) lastColumnName!: string;
  @ApiProperty({ type: Number, description: 'Sub-tasks included.' }) completed!: number;
  @ApiProperty({ type: Number, description: 'Sub-tasks included.' }) open!: number;
  @ApiProperty({ type: Boolean, description: 'Some open sub-task moves along with an open parent (P-09).' }) subtasksMoveWithParent!: boolean;
  @ApiProperty({ type: [OpenSubtaskDto], description: 'Open sub-tasks under a parent already in the last column; completion is blocked while any exist (P-09, P-19). Up to 50.' }) blockedBy!: OpenSubtaskDto[];
  @ApiProperty({ type: Number }) blockedCount!: number;
  @ApiProperty({ type: [SprintItemRefDto], description: 'Open work items that would move, up to 50.' }) openItems!: SprintItemRefDto[];
  @ApiProperty({ type: [SprintBoardRefDto], description: 'Other boards sharing the sprint; only this board\'s items move (SC-07).' }) sharedWith!: SprintBoardRefDto[];
  @ApiProperty({ type: [SprintDto], description: 'Where open items can go: future sprints in order, then other active sprints when parallel sprints are on.' }) destinations!: SprintDto[];
}

export class CompleteDestinationDto {
  @ApiProperty({ enum: ['backlog', 'sprint', 'new'] }) @IsEnum(['backlog', 'sprint', 'new']) type!: 'backlog' | 'sprint' | 'new';
  @ApiPropertyOptional({ type: Number, description: 'For type sprint: a future sprint, or another active one.' }) @OmitOnly() @IsInt() sprintId?: number;
}

export class CompleteSprintDto {
  @ApiPropertyOptional({ type: Number, description: 'The board completing it, for a shared sprint; defaults to the owner. Only its items move.' }) @OmitOnly() @IsInt() boardId?: number;
  @ApiPropertyOptional({ type: CompleteDestinationDto, description: 'Required when open work items exist (400 otherwise).' }) @OmitOnly() @ValidateNested() @Type(() => CompleteDestinationDto) destination?: CompleteDestinationDto;
}

export class CompleteResultDto {
  @ApiProperty({ type: Number }) completed!: number;
  @ApiProperty({ type: Number }) moved!: number;
  @ApiProperty({ type: SprintDto, nullable: true, description: 'Where the open items went; null for the backlog or when none were open.' }) destination!: SprintDto | null;
}

// ---------- Planning (SC-01 to SC-05) ----------

export class EstimateTotalDto {
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({ type: Number, description: 'By the board\'s statistic: minutes, story points, or the item count.' }) estimate!: number;
}

export class SprintTotalsDto {
  @ApiProperty({ type: EstimateTotalDto }) todo!: EstimateTotalDto;
  @ApiProperty({ type: EstimateTotalDto }) in_progress!: EstimateTotalDto;
  @ApiProperty({ type: EstimateTotalDto }) done!: EstimateTotalDto;
}

export class PlanningRowDto extends BoardCardDto {
  @ApiProperty({ type: Number }) subtaskCount!: number;
  @ApiProperty({ type: [BoardCardDto], description: 'Its sub-tasks in rank order. They are never rows of their own (A-06).' }) subtasks!: BoardCardDto[];
}

export class SprintSectionDto extends SprintDto {
  @ApiProperty({ type: SprintTotalsDto, description: 'Sums by status category (P-07), sub-tasks included.' }) totals!: SprintTotalsDto;
  @ApiProperty({ type: [UserSummaryDto], description: 'Distinct assignees, up to 20.' }) assignees!: UserSummaryDto[];
  @ApiProperty({ type: Boolean, description: 'Shared from another board (SC-07): show "from {ownerBoard}".' }) fromOtherBoard!: boolean;
  @ApiProperty({ type: [PlanningRowDto], description: 'Level-0 items of the board\'s filter in this sprint, in rank order.' }) rows!: PlanningRowDto[];
}

export class BacklogSectionDto extends PageInfoDto {
  @ApiProperty({ type: [PlanningRowDto], description: 'Items in no open sprint and not finished in a closed one, in rank order. Epics and sub-tasks are not rows.' }) rows!: PlanningRowDto[];
  @ApiProperty({ type: Number }) count!: number;
}

export class PlanningDto {
  @ApiProperty({ type: Number }) boardId!: number;
  @ApiProperty({ enum: ESTIMATION, enumName: 'EstimationStatistic' }) estimationStatistic!: (typeof ESTIMATION)[number];
  @ApiProperty({ type: Boolean, description: 'Site setting (SC-09, A-12): off means a second Start is refused.' }) parallelSprints!: boolean;
  @ApiProperty({ type: Boolean, description: 'Manage sprints on this board\'s space: create, move between sprints, start, complete.' }) canManage!: boolean;
  @ApiProperty({ type: Boolean, description: 'Same as canManage; the name the Active sprints page uses.' }) canManageSprints!: boolean;
  @ApiProperty({ type: Boolean, description: 'Edit work items: reorder within a list, estimates.' }) canEdit!: boolean;
  @ApiProperty({ type: BoardDisplayDto, description: 'Colours, quick filters and extra row fields (SC-19).' }) display!: BoardDisplayDto;
  @ApiProperty({ type: [SprintSectionDto], description: 'Active sprints in start order, then future sprints in position order.' }) sprints!: SprintSectionDto[];
  @ApiProperty({ type: BacklogSectionDto }) backlog!: BacklogSectionDto;
}

export class MoveToSprintDto {
  @ApiProperty({ type: [String], description: 'Level-0 work items (sub-tasks go with their parent; epics are never placed).', example: ['PTB-3'] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @Matches(KEY, { each: true, message: 'each key must be a work item key such as PTB-3' }) keys!: string[];
  @ApiProperty({ type: Number, nullable: true, description: 'A future or active sprint visible to this board, or null for the backlog.' }) @IsOptional() @IsInt() sprintId!: number | null;
  @ApiPropertyOptional({ enum: ['top', 'bottom'], description: 'Also put them at the top or bottom of the target list (Move to top, Move to bottom). Without it ranks are unchanged; use POST /work-items/{key}/rank for exact drops.' })
  @OmitOnly() @IsEnum(['top', 'bottom']) placement?: 'top' | 'bottom';
}

export class MovedDto {
  @ApiProperty({ type: Number }) moved!: number;
}

export class ParallelSprintsDto {
  @ApiProperty({ type: Boolean }) @IsBoolean() enabled!: boolean;
}


