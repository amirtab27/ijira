import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { DATE_ONLY, OmitOnly, Trim } from '../common/dto-helpers';
import { UserSummaryDto } from '../users/users.dto';

export const SWIMLANE_BASES = ['none', 'assignee', 'epic', 'subtask', 'queries'] as const;
export const COLOR_BY = ['none', 'priority', 'work_type', 'assignee', 'epic', 'queries'] as const;
export const ESTIMATION_STATS = ['original_estimate', 'story_points', 'issue_count', 'custom_field'] as const;
/** SC-19: at most three extra fields on a card; custom fields join as "cf:{id}" with BE-10. */
export const LAYOUT_FIELDS = ['labels', 'due_date', 'fix_versions', 'components', 'story_points', 'reporter'] as const;
export const LAYOUT_PATTERN = new RegExp(`^(${LAYOUT_FIELDS.join('|')}|cf:\\d+)$`);
const COLOR_TOKEN = /^[a-z][a-zA-Z0-9-]{0,19}$/;

export class SwimlaneQueryDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 60 }) @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name!: string;
  @ApiProperty({ type: String, description: 'Board filter subset; 400 INVALID_FILTER with the position otherwise.' }) @Trim() @IsString() @Length(1, 2000) query!: string;
}

export class QuickFilterDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 40 }) @Trim() @IsString() @Length(1, 40, { message: 'Name must be 1 to 40 characters' }) name!: string;
  @ApiProperty({ type: String }) @Trim() @IsString() @Length(1, 2000) query!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @IsString() @Length(0, 200) description?: string | null;
}

export class ColorRuleDto {
  @ApiProperty({ type: String, example: 'blue', description: 'A palette colour name from the design tokens, or grey.' }) @Matches(COLOR_TOKEN) color!: string;
  @ApiProperty({ type: String }) @Trim() @IsString() @Length(1, 2000) query!: string;
}

export class NonWorkingDateDto {
  @ApiProperty({ type: String, example: '2026-12-25' }) @Matches(DATE_ONLY) date!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80 }) @IsOptional() @IsString() @Length(0, 80) name?: string | null;
}

// ---------- Reading ----------

export class SwimlaneSettingsDto {
  @ApiProperty({ enum: SWIMLANE_BASES, enumName: 'SwimlaneBase', description: 'What the toolbar\'s Group starts as for people who have not picked their own.' }) base!: (typeof SWIMLANE_BASES)[number];
  @ApiProperty({ type: [SwimlaneQueryDto], description: 'In order; "Everything else" is implied last.' }) queries!: SwimlaneQueryDto[];
}

export class CardColorSettingsDto {
  @ApiProperty({ enum: COLOR_BY, enumName: 'CardColorBy' }) by!: (typeof COLOR_BY)[number];
  @ApiProperty({ type: [ColorRuleDto], description: 'For by=queries: the first match wins.' }) rules!: ColorRuleDto[];
}

export class CardLayoutDto {
  @ApiProperty({ type: [String], description: 'Extra fields on backlog rows, at most 3: labels, due_date, fix_versions, components, story_points, reporter, or a custom field as cf:{id}.' }) backlog!: string[];
  @ApiProperty({ type: [String], description: 'Extra fields on Active sprints cards, at most 3 (same choices).' }) activeSprints!: string[];
  @ApiProperty({ type: [String], description: 'Extra fields on a Kanban board\'s cards, at most 3 (same choices).' }) board!: string[];
}

export class EstimationSettingsDto {
  @ApiProperty({ enum: ESTIMATION_STATS, enumName: 'EstimationStatistic' }) statistic!: (typeof ESTIMATION_STATS)[number];
  @ApiProperty({ type: Number, nullable: true, description: 'A numeric custom field, required with custom_field (BE-10).' }) customFieldId!: number | null;
  @ApiProperty({ type: Boolean }) timeTracking!: boolean;
}

export class WorkingDaysDto {
  @ApiProperty({ type: [Number], description: 'ISO weekdays, 1 is Monday, 7 is Sunday.' }) days!: number[];
  @ApiProperty({ type: [NonWorkingDateDto], description: 'Ordered by date.' }) nonWorkingDates!: NonWorkingDateDto[];
}

export class BoardSettingsDto {
  @ApiProperty({ type: Number }) boardId!: number;
  @ApiProperty({ type: [UserSummaryDto], description: 'Board administrators: may open these settings and Configure columns for this board only (SC-18). Deactivated people stay listed.' }) admins!: UserSummaryDto[];
  @ApiProperty({ type: SwimlaneSettingsDto }) swimlanes!: SwimlaneSettingsDto;
  @ApiProperty({ type: [QuickFilterDto] }) quickFilters!: QuickFilterDto[];
  @ApiProperty({ type: CardColorSettingsDto }) cardColors!: CardColorSettingsDto;
  @ApiProperty({ type: CardLayoutDto }) cardLayout!: CardLayoutDto;
  @ApiProperty({ type: EstimationSettingsDto }) estimation!: EstimationSettingsDto;
  @ApiProperty({ type: WorkingDaysDto }) workingDays!: WorkingDaysDto;
}

export class CardFieldInfoDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'Severity' }) name!: string;
  @ApiProperty({ type: String, example: 'select', description: 'The custom field type; tells the card how to format the value.' }) type!: string;
}

/** What a board page needs to draw cards, lanes and toolbar. */
export class BoardDisplayDto {
  @ApiProperty({ enum: SWIMLANE_BASES, enumName: 'SwimlaneBase' }) swimlaneBase!: (typeof SWIMLANE_BASES)[number];
  @ApiProperty({ type: [String], description: 'Lane names for base=queries, in order; a card\'s swimlane is an index into this, or null for "Everything else".' }) swimlaneNames!: string[];
  @ApiProperty({ enum: COLOR_BY, enumName: 'CardColorBy' }) colorBy!: (typeof COLOR_BY)[number];
  @ApiProperty({ type: [String], description: 'For colorBy=queries: the colour of each rule; a card\'s colorRule indexes into it.' }) colorRules!: string[];
  @ApiProperty({ type: [QuickFilterDto], description: 'Toolbar buttons. A card lists the indexes of the ones it matches in quickFilters; the client only shows or hides cards.' }) quickFilters!: QuickFilterDto[];
  @ApiProperty({ type: [String], description: 'Extra fields to show on cards of this page.' }) cardFields!: string[];
  @ApiProperty({ type: [CardFieldInfoDto], description: 'Name and type of each custom field in cardFields (the cf:{id} entries), so a card can show "Name: value". Card custom values are keyed by id.' }) cardFieldInfo!: CardFieldInfoDto[];
  @ApiProperty({ type: CardFieldInfoDto, nullable: true, description: 'The custom field used as the estimate, when estimationStatistic is custom_field; its value is custom.estimate on cards.' }) estimateField!: CardFieldInfoDto | null;
  @ApiProperty({ enum: ESTIMATION_STATS, enumName: 'EstimationStatistic' }) estimationStatistic!: (typeof ESTIMATION_STATS)[number];
  @ApiProperty({ type: Boolean }) timeTracking!: boolean;
}

// ---------- Writing ----------

export class SetBoardAdminsDto {
  @ApiProperty({ type: [Number], description: 'Active people who can see the space.' }) @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) userIds!: number[];
}

export class SaveSwimlanesDto {
  @ApiProperty({ enum: SWIMLANE_BASES, enumName: 'SwimlaneBase' }) @IsEnum(SWIMLANE_BASES) base!: (typeof SWIMLANE_BASES)[number];
  @ApiPropertyOptional({ type: [SwimlaneQueryDto], description: 'Names are unique on the board. Kept even when base is not queries.' }) @OmitOnly() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => SwimlaneQueryDto) queries?: SwimlaneQueryDto[];
}

export class SaveQuickFiltersDto {
  @ApiProperty({ type: [QuickFilterDto], description: 'The whole list in order, at most 20. Names are unique.' }) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => QuickFilterDto) filters!: QuickFilterDto[];
}

export class SaveCardColorsDto {
  @ApiProperty({ enum: COLOR_BY, enumName: 'CardColorBy' }) @IsEnum(COLOR_BY) by!: (typeof COLOR_BY)[number];
  @ApiPropertyOptional({ type: [ColorRuleDto] }) @OmitOnly() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => ColorRuleDto) rules?: ColorRuleDto[];
}

export class SaveCardLayoutDto {
  @ApiPropertyOptional({ type: [String], description: 'labels, due_date, fix_versions, components, story_points, reporter, or cf:{id} for a custom field.' }) @OmitOnly() @IsArray() @ArrayMaxSize(3, { message: 'A card can show up to 3 extra fields.' }) @Matches(LAYOUT_PATTERN, { each: true, message: 'unknown field' }) backlog?: string[];
  @ApiPropertyOptional({ type: [String], description: 'labels, due_date, fix_versions, components, story_points, reporter, or cf:{id} for a custom field.' }) @OmitOnly() @IsArray() @ArrayMaxSize(3, { message: 'A card can show up to 3 extra fields.' }) @Matches(LAYOUT_PATTERN, { each: true, message: 'unknown field' }) activeSprints?: string[];
  @ApiPropertyOptional({ type: [String], description: 'labels, due_date, fix_versions, components, story_points, reporter, or cf:{id} for a custom field.' }) @OmitOnly() @IsArray() @ArrayMaxSize(3, { message: 'A card can show up to 3 extra fields.' }) @Matches(LAYOUT_PATTERN, { each: true, message: 'unknown field' }) board?: string[];
}

export class SaveEstimationDto {
  @ApiProperty({ enum: ESTIMATION_STATS, enumName: 'EstimationStatistic' }) @IsEnum(ESTIMATION_STATS) statistic!: (typeof ESTIMATION_STATS)[number];
  @ApiPropertyOptional({ type: Number, nullable: true }) @IsOptional() @IsInt() customFieldId?: number | null;
  @ApiProperty({ type: Boolean }) @IsBoolean() timeTracking!: boolean;
}

export class SaveWorkingDaysDto {
  @ApiProperty({ type: [Number], minItems: 1, description: 'At least one: "Pick at least one working day."' }) @IsArray() @ArrayMinSize(1, { message: 'Pick at least one working day.' }) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(1, { each: true }) @Max(7, { each: true }) days!: number[];
  @ApiProperty({ type: [NonWorkingDateDto] }) @IsArray() @ArrayMaxSize(400) @ValidateNested({ each: true }) @Type(() => NonWorkingDateDto) nonWorkingDates!: NonWorkingDateDto[];
}

export class FilterImpactRequestDto {
  @ApiProperty({ type: String, nullable: true, description: 'The filter the admin is about to save; null for all work items of the space.' }) @IsOptional() @IsString() @Length(1, 2000) filterQuery!: string | null;
}

export class FilterImpactDto {
  @ApiProperty({ type: Number, description: '"{n} work items in the active sprint no longer match this filter and will leave the board."' }) leavingActiveSprints!: number;
}
