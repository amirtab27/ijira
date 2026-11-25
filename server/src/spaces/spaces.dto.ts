import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import { DATE_ONLY, EmptyAsAbsent, IsEnum, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';
import { Permission, PERMISSIONS, PRIORITY_ICONS, SPACE_ICONS, STANDARD_FIELDS, StandardField, WORK_TYPE_COLORS, WORK_TYPE_ICONS } from './permissions';

const KEY_PATTERN = /^[A-Z]{2,10}$/;
const KEY_MESSAGE = 'key must be 2 to 10 uppercase letters';
const DEFAULT_ASSIGNEES = ['unassigned', 'lead'] as const;
const COMPONENT_ASSIGNEES = ['component_lead', 'space_default', 'unassigned'] as const;
const VERSION_STATUSES = ['unreleased', 'released', 'archived'] as const;

// ---------- Spaces ----------

export class BoardRefDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'PTB board' }) name!: string;
  @ApiProperty({ enum: ['scrum', 'kanban'], enumName: 'BoardType' }) type!: 'scrum' | 'kanban';
}

export class SpaceDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'PTB' }) key!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: String, nullable: true }) category!: string | null;
  @ApiProperty({ enum: SPACE_ICONS, enumName: 'SpaceIcon' }) icon!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) lead!: UserSummaryDto | null;
  @ApiProperty({ enum: DEFAULT_ASSIGNEES, enumName: 'SpaceDefaultAssignee' }) defaultAssignee!: 'unassigned' | 'lead';
  @ApiProperty({ type: Number, nullable: true, description: 'Preselected in the create dialog.' }) defaultPriorityId!: number | null;
  @ApiProperty({ type: Boolean, description: 'False once the space has work items: the key is then read-only.' }) keyEditable!: boolean;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) archivedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Set only in the trash list.' }) deletedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Trash only: deletedAt plus 60 days (SP-03).' }) purgeAt!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Site admins only.' }) itemCount!: number | null;
  @ApiProperty({ type: Boolean }) starred!: boolean;
  @ApiProperty({ type: Boolean, description: 'Holds Administer space: show Space settings.' }) canAdminister!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'The caller\'s role here; null for a site admin who isn\'t a member.' }) myRole!: string | null;
  @ApiProperty({ enum: PERMISSIONS, enumName: 'SpacePermission', isArray: true }) myPermissions!: Permission[];
  @ApiProperty({ type: [BoardRefDto] }) boards!: BoardRefDto[];
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class SpaceListDto extends PageInfoDto {
  @ApiProperty({ type: [SpaceDto] }) items!: SpaceDto[];
}

export class ListSpacesQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, description: 'Part of the name or key, ignoring case.', maxLength: 100 })
  @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100)
  search?: string;

  @ApiPropertyOptional({ type: String }) @IsOptional() @IsString() @Length(1, 80) category?: string;

  @ApiPropertyOptional({ type: Number }) @IsOptional() @Type(() => Number) @IsInt() leadId?: number;

  @ApiPropertyOptional({ enum: ['name', 'key', 'lead'], default: 'name' }) @IsOptional() @IsEnum(['name', 'key', 'lead']) sort: 'name' | 'key' | 'lead' = 'name';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'asc' }) @IsOptional() @IsEnum(['asc', 'desc']) dir: 'asc' | 'desc' = 'asc';

  @ApiPropertyOptional({ enum: ['active', 'archived', 'trash'], default: 'active', description: 'Archived and trash: site admins only.' })
  @IsOptional() @IsEnum(['active', 'archived', 'trash'])
  state: 'active' | 'archived' | 'trash' = 'active';
}

export class SpaceFilterOptionsDto {
  @ApiProperty({ type: [String], description: 'Categories of spaces the caller can see (P-14).' }) categories!: string[];
  @ApiProperty({ type: [UserSummaryDto], description: 'Leads of spaces the caller can see.' }) leads!: UserSummaryDto[];
}

export class UpdateSpaceDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 120 }) @OmitOnly() @Trim() @IsString() @Length(1, 120) name?: string;
  @ApiPropertyOptional({ type: String, pattern: KEY_PATTERN.source, description: 'Only while the space has no work items.' })
  @OmitOnly() @Trim() @IsString() @Matches(KEY_PATTERN, { message: KEY_MESSAGE })
  key?: string;
  @ApiPropertyOptional({ type: Number, description: 'An active user. Made an Administrator of the space if not yet a member.' }) @OmitOnly() @IsInt() leadId?: number;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80 }) @IsOptional() @Trim() @IsString() @Length(1, 80) category?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 }) @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional({ enum: SPACE_ICONS, enumName: 'SpaceIcon' }) @OmitOnly() @IsEnum(SPACE_ICONS) icon?: string;
  @ApiPropertyOptional({ enum: DEFAULT_ASSIGNEES, enumName: 'SpaceDefaultAssignee' }) @OmitOnly() @IsEnum(DEFAULT_ASSIGNEES) defaultAssignee?: 'unassigned' | 'lead';
}

export class CreateSpaceDto {
  @ApiProperty({ enum: ['kanban', 'scrum'], description: 'The type of the space\'s first board (P-03). Scrum from Phase 2.' }) @IsEnum(['kanban', 'scrum']) template!: 'kanban' | 'scrum';
  @ApiProperty({ type: String, minLength: 1, maxLength: 120 }) @Trim() @IsString() @Length(1, 120) name!: string;
  @ApiProperty({ type: String, pattern: KEY_PATTERN.source, example: 'PTB', description: 'Unique. Keys of archived and trashed spaces stay taken.' })
  @Trim() @IsString() @Matches(KEY_PATTERN, { message: KEY_MESSAGE })
  key!: string;
  @ApiPropertyOptional({ type: Number, description: 'An active user; defaults to the creator. Becomes an Administrator of the space.' }) @OmitOnly() @IsInt() leadId?: number;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 80 }) @IsOptional() @Trim() @IsString() @Length(1, 80) category?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 }) @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional({ enum: SPACE_ICONS, enumName: 'SpaceIcon', default: 'folder-kanban' }) @OmitOnly() @IsEnum(SPACE_ICONS) icon?: string;
}

// ---------- Roles, people, permissions ----------

export class RoleDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: Boolean, description: 'Administrator, Member or Viewer: cannot be renamed or deleted.' }) isDefault!: boolean;
  @ApiProperty({ type: Number }) memberCount!: number;
}

export class RoleListDto {
  @ApiProperty({ type: [RoleDto] }) items!: RoleDto[];
}

export class RoleNameDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 80, example: 'Developer' }) @Trim() @IsString() @Length(1, 80) name!: string;
}

export class RoleNamesDto {
  @ApiProperty({ type: [String], description: 'Default role names plus every name used by a space, for transition conditions.' }) items!: string[];
}

export class DeleteRoleQueryDto {
  @ApiPropertyOptional({ type: Number, description: 'Required if the role has members: the role they move to.' })
  @IsOptional() @Type(() => Number) @IsInt()
  moveMembersTo?: number;
}

export class MemberDto {
  @ApiProperty({ type: UserSummaryDto }) user!: UserSummaryDto;
  @ApiProperty({ type: String, nullable: true, description: 'Shown on the People page, to its administrators.' }) email!: string | null;
  @ApiProperty({ type: Number }) roleId!: number;
  @ApiProperty({ type: String }) roleName!: string;
}

export class MemberListDto extends PageInfoDto {
  @ApiProperty({ type: [MemberDto] }) items!: MemberDto[];
}

export class ListMembersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 100 }) @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100) search?: string;
  @ApiPropertyOptional({ type: Number }) @IsOptional() @Type(() => Number) @IsInt() roleId?: number;
}

export class AddMembersDto {
  @ApiProperty({ type: [Number], description: 'Active users who aren\'t members yet.' })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(100) @IsInt({ each: true })
  userIds!: number[];
  @ApiPropertyOptional({ type: Number, description: 'Defaults to Member.' }) @OmitOnly() @IsInt() roleId?: number;
}

export class ChangeMemberRoleDto {
  @ApiProperty({ type: Number }) @IsInt() roleId!: number;
}

export class PermissionGrantDto {
  @ApiProperty({ enum: PERMISSIONS, enumName: 'SpacePermission' }) @IsEnum(PERMISSIONS) permission!: Permission;
  @ApiProperty({ type: [Number] }) @IsArray() @ArrayMaxSize(100) @IsInt({ each: true }) roleIds!: number[];
}

export class PermissionSchemeDto {
  @ApiProperty({ enum: PERMISSIONS, enumName: 'SpacePermission', isArray: true, description: 'The 11 of US-07, in spec order.' }) permissions!: Permission[];
  @ApiProperty({ type: [RoleDto] }) roles!: RoleDto[];
  @ApiProperty({ type: [PermissionGrantDto] }) grants!: PermissionGrantDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } }, description: 'Default role names per permission, for "Reset to default".' })
  defaults!: Record<string, string[]>;
}

export class UpdatePermissionsDto {
  @ApiProperty({ type: [PermissionGrantDto], description: 'The whole matrix. Administer space must include Administrator.' })
  @IsArray() @ArrayMaxSize(PERMISSIONS.length) @ValidateNested({ each: true }) @Type(() => PermissionGrantDto)
  grants!: PermissionGrantDto[];
}

// ---------- Priorities ----------

export class PriorityDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: PRIORITY_ICONS, enumName: 'PriorityIcon' }) icon!: string;
  @ApiProperty({ type: Boolean }) isDefault!: boolean;
}

export class PriorityListDto {
  @ApiProperty({ type: [PriorityDto], description: 'In order, highest first.' }) items!: PriorityDto[];
}

export class CreatePriorityDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 60 }) @Trim() @IsString() @Length(1, 60) name!: string;
  @ApiProperty({ enum: PRIORITY_ICONS, enumName: 'PriorityIcon' }) @IsEnum(PRIORITY_ICONS) icon!: string;
}

export class UpdatePriorityDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 60 }) @OmitOnly() @Trim() @IsString() @Length(1, 60) name?: string;
  @ApiPropertyOptional({ enum: PRIORITY_ICONS, enumName: 'PriorityIcon' }) @OmitOnly() @IsEnum(PRIORITY_ICONS) icon?: string;
  @ApiPropertyOptional({ type: Boolean, description: 'true makes this the default. To change the default, set it on another.' })
  @OmitOnly() @IsBoolean()
  isDefault?: boolean;
}

export class ReorderDto {
  @ApiProperty({ type: [Number], description: 'Every id, in the new order.' }) @IsArray() @ArrayMaxSize(200) @IsInt({ each: true }) ids!: number[];
}

export class MoveItemsQueryDto {
  @ApiPropertyOptional({ type: Number, description: 'Required if work items use it: where they go instead.' })
  @IsOptional() @Type(() => Number) @IsInt()
  moveItemsTo?: number;
}

// ---------- Work types and fields ----------

export class WorkTypeDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: WORK_TYPE_ICONS, enumName: 'WorkTypeIcon' }) icon!: string;
  @ApiProperty({ enum: WORK_TYPE_COLORS, enumName: 'WorkTypeColor', description: 'A key of color.workType.' }) color!: string;
  @ApiProperty({ enum: [1, 0, -1], description: '1 epic, 0 standard, -1 sub-task (WI-01).' }) level!: number;
  @ApiProperty({ type: Number }) workflowId!: number;
  @ApiProperty({ type: String }) workflowName!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Rich text, used by the create dialog.' }) descriptionTemplate!: string | null;
  @ApiProperty({ type: Number }) fieldCount!: number;
  @ApiProperty({ type: Boolean, description: 'Epic and Sub-task levels: cannot be removed.' }) isProtected!: boolean;
}

export class WorkTypeListDto {
  @ApiProperty({ type: [WorkTypeDto] }) items!: WorkTypeDto[];
}

export class CreateWorkTypeDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 60, example: 'Dev Task' }) @Trim() @IsString() @Length(1, 60) name!: string;
  @ApiProperty({ enum: WORK_TYPE_ICONS, enumName: 'WorkTypeIcon' }) @IsEnum(WORK_TYPE_ICONS) icon!: string;
  @ApiProperty({ enum: WORK_TYPE_COLORS, enumName: 'WorkTypeColor' }) @IsEnum(WORK_TYPE_COLORS) color!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 20000 }) @IsOptional() @IsString() @Length(0, 20000) descriptionTemplate?: string | null;
}

export class UpdateWorkTypeDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 60 }) @OmitOnly() @Trim() @IsString() @Length(1, 60) name?: string;
  @ApiPropertyOptional({ enum: WORK_TYPE_ICONS, enumName: 'WorkTypeIcon' }) @OmitOnly() @IsEnum(WORK_TYPE_ICONS) icon?: string;
  @ApiPropertyOptional({ enum: WORK_TYPE_COLORS, enumName: 'WorkTypeColor' }) @OmitOnly() @IsEnum(WORK_TYPE_COLORS) color?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 20000 }) @IsOptional() @IsString() @Length(0, 20000) descriptionTemplate?: string | null;
}

export class RetypeMappingDto {
  @ApiProperty({ type: Number }) @IsInt() fromStatusId!: number;
  @ApiProperty({ type: Number, description: 'A status in the target type\'s workflow.' }) @IsInt() toStatusId!: number;
  @ApiProperty({ type: Number, description: 'The count the person saw.' }) @IsInt() itemCount!: number;
}

export class RemoveWorkTypeDto {
  @ApiPropertyOptional({ type: Number, description: 'Required if items use the type: a level-0 type in the space.' }) @OmitOnly() @IsInt() moveItemsTo?: number;
  @ApiPropertyOptional({ type: [RetypeMappingDto], description: 'For items in statuses the target type\'s workflow lacks (migration-mapping.md).' })
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => RetypeMappingDto)
  mappings?: RetypeMappingDto[];
}

export class FieldConfigDto {
  @ApiProperty({ enum: STANDARD_FIELDS, enumName: 'StandardField' }) field!: StandardField;
  @ApiProperty({ type: Boolean }) shown!: boolean;
  @ApiProperty({ type: Boolean }) required!: boolean;
  @ApiProperty({ type: Boolean, description: 'Summary, Work type, Status: always shown and required.' }) locked!: boolean;
  @ApiProperty({ type: Boolean, description: 'False for Status and Resolution, which the system sets.' }) canRequire!: boolean;
}

export class FieldConfigListDto {
  @ApiProperty({ type: [FieldConfigDto], description: 'Shown fields in order, then the rest.' }) items!: FieldConfigDto[];
}

export class FieldSettingDto {
  @ApiProperty({ enum: STANDARD_FIELDS, enumName: 'StandardField' }) @IsEnum(STANDARD_FIELDS) field!: StandardField;
  @ApiProperty({ type: Boolean }) @IsBoolean() required!: boolean;
}

export class UpdateFieldsDto {
  @ApiProperty({ type: [FieldSettingDto], description: 'The shown fields, in order. Summary, Work type and Status must be there.' })
  @IsArray() @ArrayMaxSize(STANDARD_FIELDS.length) @ValidateNested({ each: true }) @Type(() => FieldSettingDto)
  fields!: FieldSettingDto[];
}

// ---------- Versions and components ----------

export class VersionDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ enum: VERSION_STATUSES, enumName: 'VersionStatus' }) status!: 'unreleased' | 'released' | 'archived';
  @ApiProperty({ type: String, format: 'date', nullable: true }) startDate!: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) releaseDate!: string | null;
  @ApiProperty({ type: Number }) itemCount!: number;
}

export class VersionListDto {
  @ApiProperty({ type: [VersionDto], description: 'Unreleased first, then by release date.' }) items!: VersionDto[];
}

export class CreateVersionDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 120 }) @Trim() @IsString() @Length(1, 120) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 }) @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true }) @IsOptional() @Matches(DATE_ONLY) startDate?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true }) @IsOptional() @Matches(DATE_ONLY) releaseDate?: string | null;
}

export class UpdateVersionDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 120 }) @OmitOnly() @Trim() @IsString() @Length(1, 120) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 }) @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true }) @IsOptional() @Matches(DATE_ONLY) startDate?: string | null;
  @ApiPropertyOptional({ type: String, format: 'date', nullable: true }) @IsOptional() @Matches(DATE_ONLY) releaseDate?: string | null;
  @ApiPropertyOptional({ enum: VERSION_STATUSES, enumName: 'VersionStatus' }) @OmitOnly() @IsEnum(VERSION_STATUSES) status?: 'unreleased' | 'released' | 'archived';
}

export class ComponentDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) lead!: UserSummaryDto | null;
  @ApiProperty({ enum: COMPONENT_ASSIGNEES, enumName: 'ComponentDefaultAssignee' }) defaultAssignee!: string;
  @ApiProperty({ type: Number }) itemCount!: number;
}

export class ComponentListDto {
  @ApiProperty({ type: [ComponentDto], description: 'A to Z.' }) items!: ComponentDto[];
}

export class CreateComponentDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 120 }) @Trim() @IsString() @Length(1, 120) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 }) @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'An active user.' }) @IsOptional() @IsInt() leadId?: number | null;
  @ApiPropertyOptional({ enum: COMPONENT_ASSIGNEES, enumName: 'ComponentDefaultAssignee', default: 'space_default' })
  @OmitOnly() @IsEnum(COMPONENT_ASSIGNEES)
  defaultAssignee?: string;
}

export class UpdateComponentDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 120 }) @OmitOnly() @Trim() @IsString() @Length(1, 120) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 }) @IsOptional() @IsString() @Length(0, 4000) description?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) @IsOptional() @IsInt() leadId?: number | null;
  @ApiPropertyOptional({ enum: COMPONENT_ASSIGNEES, enumName: 'ComponentDefaultAssignee' }) @OmitOnly() @IsEnum(COMPONENT_ASSIGNEES) defaultAssignee?: string;
}

// ---------- Summary ----------

export class SummaryWorkTypeDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) icon!: string;
  @ApiProperty({ type: String }) color!: string;
  @ApiProperty({ type: String }) workflowName!: string;
  @ApiProperty({ type: Number }) fieldCount!: number;
}

export class SpaceSettingsSummaryDto {
  @ApiProperty({ type: [SummaryWorkTypeDto] }) workTypes!: SummaryWorkTypeDto[];
  @ApiProperty({ type: [PriorityDto] }) priorities!: PriorityDto[];
  @ApiProperty({ type: [RoleDto] }) roles!: RoleDto[];
  @ApiProperty({ type: Number }) unreleasedVersionCount!: number;
  @ApiProperty({ type: String, format: 'date', nullable: true }) nextReleaseDate!: string | null;
  @ApiProperty({ type: Number }) componentCount!: number;
}
