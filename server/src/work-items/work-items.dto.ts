import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsInt, IsNumber, IsObject, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';
import { DATE_ONLY, OmitOnly, Trim } from '../common/dto-helpers';
import { ItemCustomFieldDto } from '../custom-fields/custom-fields.dto';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';

const CATEGORIES = ['todo', 'in_progress', 'done'] as const;
const KEY_PATTERN = /^[A-Za-z]{2,10}-\d{1,9}$/;
const DATE_MESSAGE = 'must be a date such as 2026-11-30';

// ---------- Read side ----------

export class ItemWorkTypeDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, description: 'A Lucide icon name.' }) icon!: string;
  @ApiProperty({ type: String, description: 'A key of color.workType.' }) color!: string;
  @ApiProperty({ type: Number, enum: [1, 0, -1], description: '1 epic, 0 standard, -1 sub-task (WI-01).' }) level!: number;
}

export class ItemStatusDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: CATEGORIES, enumName: 'StatusCategory' }) category!: 'todo' | 'in_progress' | 'done';
  @ApiProperty({ type: Boolean }) isFinal!: boolean;
}

export class ItemResolutionDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
}

export class ItemPriorityDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) icon!: string;
}

export class ItemNamedRefDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
}

export class ItemParentDto {
  @ApiProperty({ type: String, example: 'PTB-3' }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
}

export class ItemProgressDto {
  @ApiProperty({ type: Number, description: 'Children not archived.' }) total!: number;
  @ApiProperty({ type: Number, description: 'Children in a Done-category status (P-07): "{done} of {total} done".' }) done!: number;
}

export class ItemPermissionsDto {
  @ApiProperty({ type: Boolean, description: 'Edit work items: fields, flag, links and attachments.' }) edit!: boolean;
  @ApiProperty({ type: Boolean, description: 'Change the assignee.' }) assign!: boolean;
  @ApiProperty({ type: Boolean, description: 'Move the item along its workflow.' }) transition!: boolean;
  @ApiProperty({ type: Boolean, description: 'Delete, archive and restore (P-43).' }) delete!: boolean;
  @ApiProperty({ type: Boolean, description: 'Create work items here: Add child, Clone.' }) create!: boolean;
  @ApiProperty({ type: Boolean, description: 'Add comments and edit or delete one\'s own.' }) comment!: boolean;
  @ApiProperty({ type: Boolean, description: 'Administer space: the Configure link, and deleting anyone\'s comment (A-10).' }) administer!: boolean;
}

export class TimeRollupDto {
  @ApiProperty({ type: Number, description: 'Minutes over the item and its sub-tasks.' }) originalMinutes!: number;
  @ApiProperty({ type: Number }) remainingMinutes!: number;
  @ApiProperty({ type: Number }) loggedMinutes!: number;
}

export class ItemSprintDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: ['future', 'active'], enumName: 'OpenSprintState' }) state!: 'future' | 'active';
}

export class WorkItemDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'PTB-12', description: 'The current key, which differs from the requested one after a move.' }) key!: string;
  @ApiProperty({ type: String, nullable: true, example: 'PTB-4', description: 'Set when the request used an old key: show "{movedFrom} moved to {key}." (WI-02). Only on GET.' }) movedFrom!: string | null;
  @ApiProperty({ type: String, example: 'PTB' }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: String, maxLength: 255 }) summary!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Rich text as HTML.' }) description!: string | null;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: ItemResolutionDto, nullable: true, description: 'Set only on entering a final status (P-07, P-21). Read-only.' }) resolution!: ItemResolutionDto | null;
  @ApiProperty({ type: ItemPriorityDto, nullable: true }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) reporter!: UserSummaryDto | null;
  @ApiProperty({ type: ItemParentDto, nullable: true }) parent!: ItemParentDto | null;
  @ApiProperty({ type: [String] }) labels!: string[];
  @ApiProperty({ type: [ItemNamedRefDto] }) components!: ItemNamedRefDto[];
  @ApiProperty({ type: [ItemNamedRefDto] }) fixVersions!: ItemNamedRefDto[];
  @ApiProperty({ type: [ItemNamedRefDto] }) affectsVersions!: ItemNamedRefDto[];
  @ApiProperty({ type: String, nullable: true, example: '2026-11-30' }) dueDate!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-02' }) startDate!: string | null;
  @ApiProperty({ type: Number, nullable: true }) storyPoints!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Minutes. 2w 4d 6h 45m is 7125 under the default time settings.' }) originalEstimateMinutes!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Minutes. Maintained by time tracking (Phase 2); null until then.' }) remainingEstimateMinutes!: number | null;
  @ApiProperty({ type: Number, description: 'Minutes.' }) timeSpentMinutes!: number;
  @ApiProperty({ type: TimeRollupDto, nullable: true, description: 'Separate totals including sub-tasks (TT-07); null without sub-tasks and for epics. Never add it to this item\'s own numbers.' }) rollup!: TimeRollupDto | null;
  @ApiProperty({ type: Boolean }) flagged!: boolean;
  @ApiProperty({ type: String, description: 'Position among its siblings; sorts in byte order.' }) rank!: string;
  @ApiProperty({ type: [ItemCustomFieldDto], description: 'The custom fields shown for this work type, in order, with their values (WI-03). Required ones belong in Details; the rest in More fields.' }) customFields!: ItemCustomFieldDto[];
  @ApiProperty({ type: ItemSprintDto, nullable: true, description: 'The open sprint the item is in; a sub-task shows its parent\'s (A-06). Move it with POST /boards/{id}/sprint-items.' }) sprint!: ItemSprintDto | null;
  @ApiProperty({ type: ItemProgressDto, description: 'Zeroes for a sub-task.' }) childProgress!: ItemProgressDto;
  @ApiProperty({ type: Number }) watcherCount!: number;
  @ApiProperty({ type: Boolean, description: 'Whether the caller watches this item (P-36).' }) watching!: boolean;
  @ApiProperty({ type: Boolean, description: 'Archived items open with a banner and nothing else is editable (P-43).' }) archived!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) archivedAt!: string | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) archivedBy!: UserSummaryDto | null;
  @ApiProperty({ type: ItemPermissionsDto }) permissions!: ItemPermissionsDto;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) createdBy!: UserSummaryDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resolvedAt!: string | null;
}

export class ChildItemDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: ItemPriorityDto, nullable: true }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: String }) rank!: string;
  @ApiProperty({ type: Boolean }) archived!: boolean;
}

export class ChildListDto extends PageInfoDto {
  @ApiProperty({ type: [ChildItemDto], description: 'In rank order.' }) items!: ChildItemDto[];
  @ApiProperty({ type: ItemProgressDto, description: 'Across all non-archived children, not just this page.' }) progress!: ItemProgressDto;
}

export const HISTORY_KINDS = ['text', 'status', 'resolution', 'user', 'duration', 'date', 'rich_text', 'boolean', 'created'] as const;

export class HistoryEntryDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'priority', description: 'summary, description, status, resolution, assignee, reporter, priority, parent, labels, components, fix_versions, affects_versions, due_date, start_date, story_points, original_estimate, flagged, work_type, key, archived, created.' }) field!: string;
  @ApiProperty({ enum: HISTORY_KINDS, enumName: 'HistoryValueKind', description: 'How to show the values: status as a lozenge, user as a name, duration as minutes to format, rich_text with no values ("changed Description"), created with the key in newValue.' }) kind!: (typeof HISTORY_KINDS)[number];
  @ApiProperty({ type: String, nullable: true, description: 'Null shows as an en dash. For users, the display name ("Former user" after deletion, P-38).' }) oldValue!: string | null;
  @ApiProperty({ type: String, nullable: true }) newValue!: string | null;
  @ApiProperty({ enum: CATEGORIES, enumName: 'StatusCategory', nullable: true, description: 'For kind status, when the status still exists.' }) oldCategory!: 'todo' | 'in_progress' | 'done' | null;
  @ApiProperty({ enum: CATEGORIES, enumName: 'StatusCategory', nullable: true }) newCategory!: 'todo' | 'in_progress' | 'done' | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true, description: 'Null when the system made the change.' }) actor!: UserSummaryDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) changedAt!: string;
}

export class HistoryListDto extends PageInfoDto {
  @ApiProperty({ type: [HistoryEntryDto] }) items!: HistoryEntryDto[];
}

export class HistoryQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc', description: 'Newest first by default.' }) @IsOptional() @IsEnum(['asc', 'desc']) order: 'asc' | 'desc' = 'desc';
}

// ---------- Write side ----------

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : v);
const labelList = Transform(({ value }) => (Array.isArray(value) ? value.map(text) : value));

/** Fields that create and update share. null clears a field that may be empty; leaving it out keeps it. */
export class ItemFieldsDto {
  @ApiPropertyOptional({ type: 'object', additionalProperties: true, description: 'Custom field values by field id, for example {"12": 3}. Only fields that apply to the work type (GET /spaces/{key}/work-types/{id}/custom-fields); null clears. Omitted fields take their context default on create. Required ones: 400 REQUIRED_FIELD_MISSING.' })
  @IsOptional() @IsObject() customFields?: Record<string, unknown>;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Rich text as HTML.', maxLength: 100000 }) @IsOptional() @IsString() @MaxLength(100000) description?: string | null;
  @ApiPropertyOptional({ type: [Number], description: 'Whom the description mentions with @. Active people who can see the space; each gets a Direct notification, and on edit only people newly mentioned.' })
  @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) descriptionMentionedUserIds?: number[];
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'An active member of the space (a person with a role in it); USER_NOT_ASSIGNABLE otherwise. Needs Assign work items.' }) @IsOptional() @IsInt() assigneeId?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'An active user. Defaults to the creator on create.' }) @IsOptional() @IsInt() reporterId?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'One of the space\'s priorities. Defaults to the space\'s default on create.' }) @IsOptional() @IsInt() priorityId?: number | null;
  @ApiPropertyOptional({ type: [String], description: 'Free text without spaces, up to 50 labels of 255 characters. Duplicates collapse.' })
  @OmitOnly() @IsArray() @ArrayMaxSize(50) @labelList @IsString({ each: true }) @Matches(/^\S{1,255}$/, { each: true, message: 'each label must be 1 to 255 characters with no spaces' })
  labels?: string[];
  @ApiPropertyOptional({ type: [Number] }) @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) componentIds?: number[];
  @ApiPropertyOptional({ type: [Number] }) @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) fixVersionIds?: number[];
  @ApiPropertyOptional({ type: [Number] }) @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) affectsVersionIds?: number[];
  @ApiPropertyOptional({ type: String, nullable: true, example: 'PTB-3', description: 'Epic for a standard item; a standard item for a sub-task, which cannot be cleared (WI-01).' })
  @IsOptional() @Trim() @Matches(KEY_PATTERN, { message: 'parentKey must be a work item key such as PTB-3' }) parentKey?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-11-30' }) @IsOptional() @Matches(DATE_ONLY, { message: `dueDate ${DATE_MESSAGE}` }) dueDate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: '2026-11-02' }) @IsOptional() @Matches(DATE_ONLY, { message: `startDate ${DATE_MESSAGE}` }) startDate?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, maximum: 9999 }) @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(9999) storyPoints?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: '2w 4d 6h 45m', description: 'Duration text read with the site time settings (TT-01); a bare number means hours (P-28). 400 INVALID_DURATION when unreadable. Epics have none. With nothing logged yet it also sets the remaining estimate (TT-03).' })
  @IsOptional() @Trim() @IsString() @Length(1, 40) originalEstimate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, example: '3h', description: 'Remaining estimate, same format. Editable on its own from the time tracking popover (TT-03).' })
  @IsOptional() @Trim() @IsString() @Length(1, 40) remainingEstimate?: string | null;
}

export class CreateWorkItemDto extends ItemFieldsDto {
  @ApiProperty({ type: Number, description: 'A work type of this space.' }) @IsInt() workTypeId!: number;
  @ApiProperty({ type: String, minLength: 1, maxLength: 255 }) @Trim() @IsString() @Length(1, 255, { message: 'Summary must be 1 to 255 characters' }) summary!: string;
}

export class UpdateWorkItemDto extends ItemFieldsDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 255 }) @OmitOnly() @Trim() @IsString() @Length(1, 255, { message: 'Summary must be 1 to 255 characters' }) summary?: string;
  @ApiPropertyOptional({ type: Boolean, description: 'Add or remove the flag. Logged in history.' }) @OmitOnly() @IsBoolean() flagged?: boolean;
}

export class CloneWorkItemDto {
  @ApiPropertyOptional({ type: String, description: 'Defaults to "CLONE - {summary}", cut to 255.', maxLength: 255 }) @OmitOnly() @Trim() @IsString() @Length(1, 255) summary?: string;
  @ApiPropertyOptional({ type: Boolean, default: false }) @OmitOnly() @IsBoolean() includeSubtasks?: boolean;
  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Copies the original\'s other links. A "clones" link to the original is always made.' }) @OmitOnly() @IsBoolean() includeLinks?: boolean;
}

export class MoveWorkItemDto {
  @ApiProperty({ type: String, example: 'PTB', description: 'The target space. The same space changes only the type.' }) @Trim() @IsString() @Matches(/^[A-Za-z]{2,10}$/) spaceKey!: string;
  @ApiProperty({ type: Number, description: 'A type of the target space at the same level as the item (epic to epic, standard to standard).' }) @IsInt() workTypeId!: number;
  @ApiPropertyOptional({ type: Number, description: 'Required (409 STATUS_REQUIRED) when the item\'s status is not in the target type\'s workflow.' }) @OmitOnly() @IsInt() statusId?: number;
}

export class ConvertWorkItemDto {
  @ApiProperty({ type: Number, description: 'The Sub-task type to convert a standard item to, or a standard type to convert a sub-task to.' }) @IsInt() workTypeId!: number;
  @ApiPropertyOptional({ type: String, example: 'PTB-3', description: 'Required when converting to a sub-task: a standard item of the same space.' }) @OmitOnly() @Trim() @Matches(KEY_PATTERN, { message: 'parentKey must be a work item key such as PTB-3' }) parentKey?: string;
  @ApiPropertyOptional({ type: Number, description: 'Required (409 STATUS_REQUIRED) when the item\'s status is not in the new type\'s workflow.' }) @OmitOnly() @IsInt() statusId?: number;
}

export class DeleteImpactDto {
  @ApiProperty({ type: Number, description: 'Sub-tasks that are deleted with the item: "Its {n} sub-tasks are deleted too."' }) subtasks!: number;
  @ApiProperty({ type: Number, description: 'Children of an epic, which lose their parent.' }) children!: number;
}
