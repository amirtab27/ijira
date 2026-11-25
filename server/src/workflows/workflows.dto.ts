import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, ValidateIf, ValidateNested } from 'class-validator';
import { EmptyAsAbsent, IsEnum, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';

const CATEGORIES = ['todo', 'in_progress', 'done'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Fields a transition validator can insist on. Custom fields join this in BE-10. */
export const REQUIRABLE_FIELDS = [
  'description',
  'assignee',
  'priority',
  'due_date',
  'start_date',
  'story_points',
  'original_estimate',
  'labels',
  'components',
  'fix_versions',
  'affects_versions',
] as const;
export type RequirableField = (typeof REQUIRABLE_FIELDS)[number];

export class StatusDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'In Progress' }) name!: string;
  @ApiProperty({ enum: CATEGORIES, enumName: 'StatusCategory', description: 'Drives progress and colours only (P-07).' }) category!: Category;
  @ApiProperty({ type: Boolean, description: 'Entering this status sets the resolution; leaving it clears it (P-21).' }) isFinal!: boolean;
}

export class StatusUsageDto {
  @ApiProperty({ type: Number, description: 'Items in this status, across the site: what a final flag change touches (P-24).' }) itemCount!: number;
  @ApiProperty({ type: Number }) workflowCount!: number;
  @ApiProperty({ type: [String], description: 'Names of the workflows using it.' }) workflowNames!: string[];
  @ApiProperty({ type: Number, description: 'Published transitions into it with a set-resolution post-function.' }) transitionsSettingResolution!: number;
}

export class StatusAdminRowDto extends StatusDto {
  @ApiProperty({ type: StatusUsageDto, nullable: true, description: 'Site admins only; null for others.' }) usage!: StatusUsageDto | null;
}

export class StatusListDto extends PageInfoDto {
  @ApiProperty({ type: [StatusAdminRowDto], description: 'Ordered by category (To Do, In Progress, Done), then name.' }) items!: StatusAdminRowDto[];
}

export class ListStatusesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 100 }) @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100) search?: string;
  @ApiPropertyOptional({ enum: CATEGORIES, enumName: 'StatusCategory' }) @IsOptional() @IsEnum(CATEGORIES) category?: Category;
}

export class CreateStatusDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 60 }) @Trim() @IsString() @Length(1, 60) name!: string;
  @ApiProperty({ enum: CATEGORIES, enumName: 'StatusCategory' }) @IsEnum(CATEGORIES) category!: Category;
  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Done category only (provisional rule).' }) @OmitOnly() @IsBoolean() isFinal?: boolean;
}

export class UpdateStatusDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 60, description: 'Renaming changes neither category nor flag (WF-01).' })
  @OmitOnly() @Trim() @IsString() @Length(1, 60)
  name?: string;
  @ApiPropertyOptional({ enum: CATEGORIES, enumName: 'StatusCategory', description: 'A final status must stay in Done: remove final first.' })
  @OmitOnly() @IsEnum(CATEGORIES)
  category?: Category;
  @ApiPropertyOptional({ type: Boolean, description: 'Takes effect at once on items in this status: they gain or lose resolution, dated now, with history (P-24).' })
  @OmitOnly() @IsBoolean()
  isFinal?: boolean;
}

export class ResolutionDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: "Won't Do" }) name!: string;
}

export class ResolutionListDto {
  @ApiProperty({ type: [ResolutionDto] }) items!: ResolutionDto[];
}

export class ConditionsDto {
  @ApiPropertyOptional({ type: [String], description: 'Only people holding one of these space roles, matched by name in the item\'s space.' })
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @Length(1, 80, { each: true })
  roles?: string[];

  @ApiPropertyOptional({ type: Boolean, description: 'Only the current assignee.' })
  @IsOptional() @IsBoolean()
  assigneeOnly?: boolean;
}

export class ValidatorsDto {
  @ApiPropertyOptional({ enum: REQUIRABLE_FIELDS, isArray: true, description: 'These fields must have a value on the item.' })
  @IsOptional() @IsArray() @IsEnum(REQUIRABLE_FIELDS, { each: true })
  requiredFields?: RequirableField[];

  @ApiPropertyOptional({ type: Boolean, description: 'The move must carry a comment.' })
  @IsOptional() @IsBoolean()
  requireComment?: boolean;
}

export class PostFunctionsDto {
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Allowed only into a final status (P-21); does nothing if the flag is later removed.' })
  @IsOptional() @IsInt()
  setResolutionId?: number | null;

  @ApiPropertyOptional({ type: Boolean }) @IsOptional() @IsBoolean() assignToReporter?: boolean;
  @ApiPropertyOptional({ type: Boolean }) @IsOptional() @IsBoolean() clearAssignee?: boolean;
}

export class WorkflowStatusInputDto {
  @ApiProperty({ type: Number }) @IsInt() statusId!: number;
  @ApiPropertyOptional({ type: Boolean, description: 'The start status. Publishing needs exactly one.' }) @IsOptional() @IsBoolean() isInitial?: boolean;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Position in the diagram.' }) @IsOptional() @IsInt() layoutX?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) @IsOptional() @IsInt() layoutY?: number | null;
}

export class TransitionInputDto {
  @ApiPropertyOptional({ type: Number, description: 'Keep the id of a published transition being edited, so it keeps its identity.' })
  @IsOptional() @IsInt()
  id?: number;
  @ApiProperty({ type: Number, nullable: true, description: 'Null: from any status, which is "Allow all" on the target (WF-05).' })
  @ValidateIf((_, v) => v !== null) @IsInt()
  fromStatusId!: number | null;
  @ApiProperty({ type: Number }) @IsInt() toStatusId!: number;
  @ApiProperty({ type: String, description: 'Button or menu text.', minLength: 1, maxLength: 80 }) @Trim() @IsString() @Length(1, 80) name!: string;
  @ApiPropertyOptional({ type: ConditionsDto }) @IsOptional() @ValidateNested() @Type(() => ConditionsDto) conditions?: ConditionsDto;
  @ApiPropertyOptional({ type: ValidatorsDto }) @IsOptional() @ValidateNested() @Type(() => ValidatorsDto) validators?: ValidatorsDto;
  @ApiPropertyOptional({ type: PostFunctionsDto }) @IsOptional() @ValidateNested() @Type(() => PostFunctionsDto) postFunctions?: PostFunctionsDto;
}

/** The statuses and transitions as drawn. The order of `statuses` is the list view's. */
export class WorkflowDefinitionDto {
  @ApiProperty({ type: [WorkflowStatusInputDto] })
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => WorkflowStatusInputDto)
  statuses!: WorkflowStatusInputDto[];

  @ApiProperty({ type: [TransitionInputDto] })
  @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => TransitionInputDto)
  transitions!: TransitionInputDto[];
}

export class SaveDraftDto extends WorkflowDefinitionDto {
  @ApiProperty({ type: Number, description: 'The published version this draft builds on. 409 WORKFLOW_CHANGED if someone has published since.' })
  @IsInt()
  baseVersion!: number;
}

export class CreateWorkflowDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 120 }) @Trim() @IsString() @Length(1, 120) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 }) @IsOptional() @Trim() @IsString() @Length(0, 1000) description?: string | null;
}

export class UpdateWorkflowDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 120 }) @OmitOnly() @Trim() @IsString() @Length(1, 120) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 }) @IsOptional() @Trim() @IsString() @Length(0, 1000) description?: string | null;
}

export class CopyWorkflowDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 120, example: 'Copy of Default workflow' }) @Trim() @IsString() @Length(1, 120) name!: string;
}

export class StatusMappingDto {
  @ApiProperty({ type: Number, description: 'The status the items are leaving.' }) @IsInt() fromStatusId!: number;
  @ApiProperty({ type: Number, description: 'Work types belong to one space, so this also says which space. Send one mapping per row of the impact (status x work type), never summed across work types or spaces.' }) @IsInt() workTypeId!: number;
  @ApiProperty({ type: Number, description: 'A status in the new workflow.' }) @IsInt() toStatusId!: number;
  @ApiProperty({ type: Number, description: 'That row\'s own count, as the impact returned it. A different count, a missing row or an extra mapping is 409 MIGRATION_COUNTS_CHANGED.' }) @IsInt() itemCount!: number;
}

export class PublishWorkflowDto {
  @ApiPropertyOptional({ type: [StatusMappingDto], description: 'One per row of the impact, if it has any (WF-06).' })
  @IsOptional() @IsArray() @ArrayMaxSize(2000) @ValidateNested({ each: true }) @Type(() => StatusMappingDto)
  mappings?: StatusMappingDto[];
}

export class SetWorkTypeWorkflowDto extends PublishWorkflowDto {
  @ApiProperty({ type: Number, description: 'A published workflow.' }) @IsInt() workflowId!: number;
}

export class WorkTypeWorkflowImpactDto {
  @ApiProperty({ type: Number }) @IsInt() workflowId!: number;
}

export class RequiredMappingDto {
  @ApiProperty({ type: Number }) statusId!: number;
  @ApiProperty({ type: String }) statusName!: string;
  @ApiProperty({ type: Boolean }) statusIsFinal!: boolean;
  @ApiProperty({ type: Number }) workTypeId!: number;
  @ApiProperty({ type: String }) workTypeName!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: Number, description: 'Archived and deleted items count too: restoring one must not bring back a status that has gone.' }) itemCount!: number;
}

export class BoardColumnsDto {
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: Number }) boardId!: number;
  @ApiProperty({ type: String }) boardName!: string;
  @ApiProperty({ type: [Number], description: 'Statuses placed in its columns. A target not here leaves the board (WF-07).' }) statusIds!: number[];
}

export class MigrationImpactDto {
  @ApiProperty({ type: [RequiredMappingDto], description: 'One row per status, work type and space. Empty means no mapping is needed.' })
  requiredMappings!: RequiredMappingDto[];
  @ApiProperty({ type: [BoardColumnsDto], description: 'Boards in the affected spaces.' })
  boards!: BoardColumnsDto[];
}

export class WorkflowStatusDto extends StatusDto {
  @ApiProperty({ type: Boolean }) isInitial!: boolean;
  @ApiProperty({ type: Number, nullable: true }) layoutX!: number | null;
  @ApiProperty({ type: Number, nullable: true }) layoutY!: number | null;
}

export class TransitionDto {
  @ApiProperty({ type: Number, nullable: true, description: 'Null in a draft for a transition not yet published.' }) id!: number | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Null: from any status (WF-05).' }) fromStatusId!: number | null;
  @ApiProperty({ type: Number }) toStatusId!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: ConditionsDto }) conditions!: ConditionsDto;
  @ApiProperty({ type: ValidatorsDto }) validators!: ValidatorsDto;
  @ApiProperty({ type: PostFunctionsDto }) postFunctions!: PostFunctionsDto;
}

export class DefinitionDto {
  @ApiProperty({ type: [WorkflowStatusDto] }) statuses!: WorkflowStatusDto[];
  @ApiProperty({ type: [TransitionDto] }) transitions!: TransitionDto[];
}

export class DraftDto extends DefinitionDto {
  @ApiProperty({ type: Number }) baseVersion!: number;
  @ApiProperty({ type: Boolean, description: 'Someone published since this draft began: "This workflow changed. Reload to see the latest."' }) stale!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) updatedBy!: UserSummaryDto | null;
}

export class WorkflowUseDto {
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: Number }) workTypeId!: number;
  @ApiProperty({ type: String }) workTypeName!: string;
}

export class WorkflowSummaryDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: Boolean, description: 'The locked default new spaces use (provisional rule). Copy it to change it.' }) isTemplate!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Set when a board administrator\'s new column made the space its own copy of a workflow; only that space can use it. Site admins can still edit it.' }) ownerSpaceKey!: string | null;
  @ApiProperty({ type: Number, description: 'Publishes so far. 0: never published, so no work type can use it yet.' }) version!: number;
  @ApiProperty({ type: Boolean }) hasDraft!: boolean;
  @ApiProperty({ type: Number, description: 'In the published version.' }) statusCount!: number;
  @ApiProperty({ type: Number, description: 'Spaces using it, among those the caller can see.' }) spaceCount!: number;
  @ApiProperty({ type: Number }) workTypeCount!: number;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class WorkflowListDto extends PageInfoDto {
  @ApiProperty({ type: [WorkflowSummaryDto] }) items!: WorkflowSummaryDto[];
}

export class WorkflowDto extends WorkflowSummaryDto {
  @ApiProperty({ type: DefinitionDto, description: 'What items use now.' }) published!: DefinitionDto;
  @ApiProperty({ type: DraftDto, nullable: true }) draft!: DraftDto | null;
  @ApiProperty({ type: [WorkflowUseDto], description: 'Only uses in spaces the caller can see.' }) usedBy!: WorkflowUseDto[];
  @ApiProperty({ type: Boolean, description: 'Site admins, except on the locked default (provisional rule).' }) canEdit!: boolean;
}

export class AvailableTransitionDto {
  @ApiProperty({ type: Number }) transitionId!: number;
  @ApiProperty({ type: String, description: 'Button or menu text.' }) name!: string;
  @ApiProperty({ type: Boolean, description: 'An allow-all transition (WF-05).' }) fromAny!: boolean;
  @ApiProperty({ type: Number }) toStatusId!: number;
  @ApiProperty({ type: String }) toStatusName!: string;
  @ApiProperty({ enum: CATEGORIES, enumName: 'StatusCategory' }) toCategory!: Category;
  @ApiProperty({ type: Boolean, description: 'Moving there sets a resolution; offer the choice unless resolutionFixed.' }) toFinal!: boolean;
  @ApiProperty({ type: Boolean, description: 'A post-function sets the resolution, so any choice sent is ignored.' }) resolutionFixed!: boolean;
  @ApiProperty({ type: Boolean }) requiresComment!: boolean;
  @ApiProperty({ enum: REQUIRABLE_FIELDS, isArray: true, description: 'Required fields the item has no value for: the move will be refused until they are filled.' }) missingFields!: RequirableField[];
}

export class AvailableTransitionListDto {
  @ApiProperty({ type: [AvailableTransitionDto], description: 'Only moves whose conditions the caller meets (WF-04); empty without the Transition permission.' })
  items!: AvailableTransitionDto[];
}

export class ExecuteTransitionDto {
  @ApiProperty({ type: Number }) @IsInt() transitionId!: number;
  @ApiPropertyOptional({ type: Number, description: "Only into a final status: Won't Do, for example (A-09). Otherwise Done." })
  @OmitOnly() @IsInt()
  resolutionId?: number;
  @ApiPropertyOptional({ type: String, maxLength: 32000 }) @OmitOnly() @IsString() @Length(0, 32000)
  comment?: string;
}

export class TransitionResultDto {
  @ApiProperty({ type: String, example: 'PTB-12' }) key!: string;
  @ApiProperty({ type: Number }) statusId!: number;
  @ApiProperty({ type: Number, nullable: true }) resolutionId!: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resolvedAt!: string | null;
  @ApiProperty({ type: Number, nullable: true }) assigneeId!: number | null;
}
