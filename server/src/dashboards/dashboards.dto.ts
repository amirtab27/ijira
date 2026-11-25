import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Length, Matches, Min } from 'class-validator';
import { EmptyAsAbsent, IsEnum, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { ActivityDto, ForYouItemDto, SearchRowDto } from '../search/search.dto';
import { UserSummaryDto } from '../users/users.dto';

export const LAYOUTS = ['one', 'two_equal', 'two_wide_left', 'two_wide_right', 'three'] as const;
export const COLUMNS_OF: Record<(typeof LAYOUTS)[number], number> = { one: 1, two_equal: 2, two_wide_left: 2, two_wide_right: 2, three: 3 };
export const GADGET_TYPES = ['filter_results', 'assigned_to_me', 'sprint_burndown', 'created_vs_resolved', 'pie_chart', 'recent_activity'] as const;
export const MAX_GADGETS = 20;
export const SHARE_LEVELS = ['private', 'space', 'group'] as const;

export class DashboardSharingDto {
  @ApiProperty({ enum: SHARE_LEVELS, enumName: 'DashboardSharing', description: 'private: only the owner. space: members of one space. group: members of one group. Always view-only (P-73); there is no Everyone.' }) level!: (typeof SHARE_LEVELS)[number];
  @ApiProperty({ type: String, nullable: true, example: 'PTB' }) spaceKey!: string | null;
  @ApiProperty({ type: String, nullable: true }) spaceName!: string | null;
  @ApiProperty({ type: Number, nullable: true }) groupId!: number | null;
  @ApiProperty({ type: String, nullable: true }) groupName!: string | null;
}

export class GadgetDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ enum: GADGET_TYPES, enumName: 'GadgetType' }) type!: (typeof GADGET_TYPES)[number];
  @ApiProperty({ type: String, nullable: true, description: 'The owner\'s own title; null means the gadget\'s default name.' }) title!: string | null;
  @ApiProperty({ type: 'object', additionalProperties: true, description: 'Settings with defaults filled in. Shapes are in the gadget catalogue.' }) settings!: Record<string, unknown>;
  @ApiProperty({ type: Boolean, description: 'False while a required setting is missing: its data says needs_setup.' }) configured!: boolean;
  @ApiProperty({ type: Number, description: 'Zero-based column of the dashboard\'s layout.' }) column!: number;
  @ApiProperty({ type: Number, description: 'Zero-based position in the column.' }) position!: number;
}

export class DashboardSummaryDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ enum: LAYOUTS, enumName: 'DashboardLayout', description: 'one; two_equal 1:1 (default); two_wide_left 2:1; two_wide_right 1:2; three 1:1:1.' }) layout!: (typeof LAYOUTS)[number];
  @ApiProperty({ type: Boolean, description: 'The caller\'s default, which For you shows. Only ever true for your own dashboards.' }) isDefault!: boolean;
  @ApiProperty({ type: UserSummaryDto }) owner!: UserSummaryDto;
  @ApiProperty({ type: DashboardSharingDto }) sharing!: DashboardSharingDto;
  @ApiProperty({ type: Number }) gadgetCount!: number;
  @ApiProperty({ type: Boolean, description: 'The owner. Everyone else it is shared with has a view-only dashboard (P-73).' }) canEdit!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'When the caller last opened it.' }) lastViewedAt!: string | null;
}

export class DashboardDto extends DashboardSummaryDto {
  @ApiProperty({ type: [GadgetDto], description: 'In column order, then position.' }) gadgets!: GadgetDto[];
  @ApiProperty({ type: Number, description: 'How many columns the layout has.' }) columns!: number;
}

export class DashboardListDto extends PageInfoDto {
  @ApiProperty({ type: [DashboardSummaryDto] }) items!: DashboardSummaryDto[];
}

export class DefaultDashboardDto {
  @ApiProperty({ type: DashboardDto, nullable: true, description: 'The caller\'s default dashboard, or null when none is marked (For you then shows Assigned to me as before).' }) dashboard!: DashboardDto | null;
}

export class DashboardListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['mine', 'shared'], default: 'mine', description: 'mine: dashboards you own. shared: dashboards other people shared with a space or group you belong to. Site admins see no one else\'s dashboards (P-73).' }) @IsOptional() @IsEnum(['mine', 'shared']) scope?: 'mine' | 'shared';
  @ApiPropertyOptional({ enum: ['name', 'recent'], default: 'name', description: 'recent: mine puts the default first, then last viewed; shared by last viewed. No cursor.' }) @IsOptional() @IsEnum(['name', 'recent']) sort?: 'name' | 'recent';
  @ApiPropertyOptional({ type: String, maxLength: 100 }) @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100) search?: string;
}

export class CreateDashboardDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 80, description: 'Unique among your own dashboards, ignoring case.' }) @Trim() @IsString() @Length(1, 80, { message: 'Name must be 1 to 80 characters' }) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 }) @IsOptional() @IsString() @Length(0, 300) description?: string | null;
  @ApiPropertyOptional({ enum: LAYOUTS, enumName: 'DashboardLayout', default: 'two_equal' }) @IsOptional() @IsEnum(LAYOUTS) layout?: (typeof LAYOUTS)[number];
}

export class UpdateDashboardDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 80 }) @IsOptional() @Trim() @IsString() @Length(1, 80, { message: 'Name must be 1 to 80 characters' }) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 300 }) @IsOptional() @IsString() @Length(0, 300) description?: string | null;
  @ApiPropertyOptional({ enum: LAYOUTS, enumName: 'DashboardLayout', description: 'Fewer columns: gadgets in the removed columns go to the end of the last column in their order. More columns: nothing moves.' }) @IsOptional() @IsEnum(LAYOUTS) layout?: (typeof LAYOUTS)[number];
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'The updatedAt you opened it with; 409 DASHBOARD_CHANGED if it has moved on.' }) @IsOptional() @IsString() expectedUpdatedAt?: string;
}

export class SetSharingDto {
  @ApiProperty({ enum: SHARE_LEVELS, enumName: 'DashboardSharing' }) @IsEnum(SHARE_LEVELS) level!: (typeof SHARE_LEVELS)[number];
  @ApiPropertyOptional({ type: String, example: 'PTB', description: 'Required for space: a space you are a member of.' }) @IsOptional() @Matches(/^[A-Za-z]{2,10}$/) spaceKey?: string;
  @ApiPropertyOptional({ type: Number, description: 'Required for group: an existing user group.' }) @IsOptional() @IsInt() groupId?: number;
}

export class SetDefaultDto {
  @ApiProperty({ type: Boolean, description: 'true makes this your default and clears the previous one; false clears it. Own dashboards only (403 otherwise).' }) @IsBoolean() isDefault!: boolean;
}

export class CopyDashboardDto {
  @ApiPropertyOptional({ type: String, maxLength: 80, description: 'Default "{name} (copy)", numbered if you already have that name.' }) @IsOptional() @Trim() @IsString() @Length(1, 80) name?: string;
}

export class AddGadgetDto {
  @ApiProperty({ enum: GADGET_TYPES, enumName: 'GadgetType' }) @IsEnum(GADGET_TYPES) type!: (typeof GADGET_TYPES)[number];
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 60 }) @IsOptional() @Trim() @IsString() @Length(0, 60) title?: string | null;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true, description: 'May be empty or partial: the gadget is then added with configured false, and the Configure dialog completes it (cancelling there deletes it).' }) @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

export class UpdateGadgetDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 60 }) @IsOptional() @Trim() @IsString() @Length(0, 60) title?: string | null;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true, description: 'The whole settings object. Required settings must be present (400 with the field).' }) @IsOptional() @IsObject() settings?: Record<string, unknown>;
}

export class SaveLayoutDto {
  @ApiProperty({ enum: LAYOUTS, enumName: 'DashboardLayout' }) @IsEnum(LAYOUTS) layout!: (typeof LAYOUTS)[number];
  @ApiProperty({ type: 'array', items: { type: 'array', items: { type: 'integer' } }, description: 'Gadget ids per column, top to bottom. One list per column of the layout; together they name every gadget exactly once.' }) @IsArray() @ArrayMaxSize(3) @IsArray({ each: true }) @ArrayMaxSize(MAX_GADGETS, { each: true }) columns!: number[][];
  @ApiPropertyOptional({ type: String, format: 'date-time', description: 'The updatedAt you opened it with; 409 DASHBOARD_CHANGED if it has moved on.' }) @IsOptional() @IsString() expectedUpdatedAt?: string;
}

export class GadgetSettingDto {
  @ApiProperty({ type: String, example: 'filterId' }) key!: string;
  @ApiProperty({ type: String, example: 'Filter' }) label!: string;
  @ApiProperty({ enum: ['filter', 'board', 'sprint', 'source', 'select', 'multiselect', 'boolean', 'spaces'], description: 'How the Configure dialog asks for it.' }) kind!: string;
  @ApiProperty({ type: Boolean }) required!: boolean;
  @ApiProperty({ nullable: true, description: 'The default, any JSON.' }) default!: unknown;
  @ApiProperty({ type: [String], description: 'Allowed values for select and multiselect, as strings.' }) options!: string[];
}

export class GadgetCatalogueItemDto {
  @ApiProperty({ enum: GADGET_TYPES, enumName: 'GadgetType' }) type!: (typeof GADGET_TYPES)[number];
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) description!: string;
  @ApiProperty({ enum: ['Work items', 'Charts', 'Activity'] }) category!: string;
  @ApiProperty({ type: [GadgetSettingDto] }) settings!: GadgetSettingDto[];
}

export class GadgetCatalogueDto {
  @ApiProperty({ type: [GadgetCatalogueItemDto], description: 'Only what exists; the picker shows exactly these (P-02).' }) items!: GadgetCatalogueItemDto[];
  @ApiProperty({ type: Number, description: 'Gadgets one dashboard can hold.' }) maxGadgets!: number;
}

// ---------- Gadget data ----------

export class FilterResultsDataDto {
  @ApiProperty({ type: Number }) filterId!: number;
  @ApiProperty({ type: String }) filterName!: string;
  @ApiProperty({ type: String, description: 'The filter\'s query, for "Open in search".' }) query!: string;
  @ApiProperty({ type: Number, description: 'Matching items the viewer may see; can be fewer than the owner sees (P-14).' }) total!: number;
  @ApiProperty({ type: [String], description: 'Columns chosen in the settings, besides key and summary.' }) columns!: string[];
  @ApiProperty({ type: [SearchRowDto], description: 'Up to rows, in the filter\'s own order.' }) rows!: SearchRowDto[];
}

export class AssignedDataDto {
  @ApiProperty({ type: [ForYouItemDto], description: 'The viewer\'s own open items (P-34), as For you shows them.' }) items!: ForYouItemDto[];
}

export class GadgetBurndownPointDto {
  @ApiProperty({ type: String }) date!: string;
  @ApiProperty({ type: Boolean }) working!: boolean;
  @ApiProperty({ type: Boolean }) actual!: boolean;
  @ApiProperty({ type: Number, nullable: true }) scope!: number | null;
  @ApiProperty({ type: Number, nullable: true }) completed!: number | null;
  @ApiProperty({ type: Number, nullable: true }) remaining!: number | null;
  @ApiProperty({ type: Number, nullable: true }) ideal!: number | null;
  @ApiProperty({ type: Number }) addedEstimate!: number;
  @ApiProperty({ type: Number }) removedEstimate!: number;
}

export class BurndownGadgetDto {
  @ApiProperty({ type: Number }) boardId!: number;
  @ApiProperty({ type: String }) boardName!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Null when the gadget follows the active sprint and none is active.' }) sprintId!: number | null;
  @ApiProperty({ type: String, nullable: true }) sprintName!: string | null;
  @ApiProperty({ enum: ['items', 'points', 'minutes'], enumName: 'ReportUnit' }) unit!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Remaining at the last actual point.' }) remaining!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Working days left including today; null for a completed sprint.' }) daysLeft!: number | null;
  @ApiProperty({ type: [GadgetBurndownPointDto] }) points!: GadgetBurndownPointDto[];
}

export class GadgetPeriodPointDto {
  @ApiProperty({ type: String }) date!: string;
  @ApiProperty({ type: Number }) created!: number;
  @ApiProperty({ type: Number }) resolved!: number;
  @ApiProperty({ type: Number, description: 'Running total of created in the period when cumulative totals are on; otherwise the same as created.' }) createdTotal!: number;
  @ApiProperty({ type: Number }) resolvedTotal!: number;
}

export class CreatedResolvedGadgetDto {
  @ApiProperty({ type: String }) sourceName!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'The board, when the source is a board (for "Open full report").' }) boardId!: number | null;
  @ApiProperty({ type: Number, nullable: true }) filterId!: number | null;
  @ApiProperty({ type: Number }) totalCreated!: number;
  @ApiProperty({ type: Number }) totalResolved!: number;
  @ApiProperty({ type: [GadgetPeriodPointDto] }) points!: GadgetPeriodPointDto[];
}

export class GadgetPieSegmentDto {
  @ApiProperty({ type: String }) label!: string;
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({ type: String, nullable: true, description: 'Search query for the segment; null for a filter source or the Other group.' }) query!: string | null;
}

export class PieGadgetDto {
  @ApiProperty({ type: String }) sourceName!: string;
  @ApiProperty({ type: Number, nullable: true }) boardId!: number | null;
  @ApiProperty({ type: String }) by!: string;
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: [GadgetPieSegmentDto], description: 'The first seven groups in the field\'s natural order, then "Other" when there are more.' }) segments!: GadgetPieSegmentDto[];
}

export class ActivityGadgetDto {
  @ApiProperty({ type: Number, description: 'Spaces the feed covers.' }) spaceCount!: number;
  @ApiProperty({ type: Boolean, description: 'Every space the viewer can browse.' }) allSpaces!: boolean;
  @ApiProperty({ type: [ActivityDto] }) items!: ActivityDto[];
}

export class GadgetDataDto {
  @ApiProperty({ type: Number }) gadgetId!: number;
  @ApiProperty({ enum: GADGET_TYPES, enumName: 'GadgetType' }) type!: (typeof GADGET_TYPES)[number];
  @ApiProperty({ enum: ['ok', 'needs_setup', 'unavailable'], description: 'unavailable: the source (filter, board or sprint) was deleted or the viewer cannot see it; the same answer either way, so nothing leaks (P-14).' }) status!: 'ok' | 'needs_setup' | 'unavailable';
  @ApiProperty({ type: String, nullable: true, description: 'The line under the gadget title, such as the filter name.' }) subtitle!: string | null;
  @ApiPropertyOptional({ type: FilterResultsDataDto }) filterResults?: FilterResultsDataDto;
  @ApiPropertyOptional({ type: AssignedDataDto }) assigned?: AssignedDataDto;
  @ApiPropertyOptional({ type: BurndownGadgetDto }) burndown?: BurndownGadgetDto;
  @ApiPropertyOptional({ type: CreatedResolvedGadgetDto }) createdVsResolved?: CreatedResolvedGadgetDto;
  @ApiPropertyOptional({ type: PieGadgetDto }) pie?: PieGadgetDto;
  @ApiPropertyOptional({ type: ActivityGadgetDto }) activity?: ActivityGadgetDto;
}
