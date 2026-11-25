import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';
import { EmptyAsAbsent, IsEnum, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';

export const SHARING_LEVELS = ['private', 'space', 'group', 'everyone'] as const;

export class SharingDto {
  @ApiProperty({ enum: SHARING_LEVELS, enumName: 'FilterSharing', description: 'private: only the owner. space: members of the space. group: members of the group. everyone: all signed-in users.' }) @IsEnum(SHARING_LEVELS) level!: (typeof SHARING_LEVELS)[number];
  @ApiPropertyOptional({ type: String, example: 'PTB', description: 'Required for level space: a space the caller can see.' }) @IsOptional() @Matches(/^[A-Za-z]{2,10}$/) spaceKey?: string | null;
  @ApiPropertyOptional({ type: Number, description: 'Required for level group.' }) @IsOptional() @IsInt() groupId?: number | null;
}

export class SharingInfoDto {
  @ApiProperty({ enum: SHARING_LEVELS, enumName: 'FilterSharing' }) level!: (typeof SHARING_LEVELS)[number];
  @ApiProperty({ type: String, nullable: true }) spaceKey!: string | null;
  @ApiProperty({ type: String, nullable: true }) spaceName!: string | null;
  @ApiProperty({ type: Number, nullable: true }) groupId!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'Group name only; members are never shown here.' }) groupName!: string | null;
}

export class BoardUseDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
}

export class SavedFilterDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, description: 'Query text.' }) query!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) owner!: UserSummaryDto | null;
  @ApiProperty({ type: SharingInfoDto }) sharing!: SharingInfoDto;
  @ApiProperty({ type: Number, description: 'Boards that follow this filter. Editing it changes them; deleting is blocked while any exist (P-58).' }) boardCount!: number;
  @ApiProperty({ type: Boolean }) starred!: boolean;
  @ApiProperty({ type: Boolean, description: 'The owner or a site admin: rename, change sharing, edit, delete.' }) canEdit!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class SavedFilterListDto extends PageInfoDto {
  @ApiProperty({ type: [SavedFilterDto] }) items!: SavedFilterDto[];
}

export const FILTER_TABS = ['starred', 'mine', 'shared', 'all'] as const;

export class FilterListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: FILTER_TABS, enumName: 'FilterTab', default: 'mine', description: 'all is for site admins.' }) @IsOptional() @IsEnum(FILTER_TABS) tab: (typeof FILTER_TABS)[number] = 'mine';
  @ApiPropertyOptional({ type: String, maxLength: 100 }) @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100) search?: string;
  @ApiPropertyOptional({ type: Number, description: 'Shared with me: only this owner.' }) @IsOptional() @Type(() => Number) @IsInt() ownerId?: number;
}

export class CreateFilterDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 100 }) @Trim() @IsString() @Length(1, 100, { message: 'Name must be 1 to 100 characters' }) name!: string;
  @ApiProperty({ type: String, maxLength: 5000, description: 'Valid query text (400 INVALID_FILTER with the position otherwise).' }) @IsString() @Length(0, 5000) query!: string;
  @ApiPropertyOptional({ type: SharingDto, description: 'Defaults to private.' }) @IsOptional() @ValidateNested() @Type(() => SharingDto) sharing?: SharingDto;
}

export class UpdateFilterDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 100 }) @IsOptional() @Trim() @IsString() @Length(1, 100, { message: 'Name must be 1 to 100 characters' }) name?: string;
  @ApiPropertyOptional({ type: String, maxLength: 5000 }) @IsOptional() @IsString() @Length(0, 5000) query?: string;
  @ApiPropertyOptional({ type: SharingDto }) @IsOptional() @ValidateNested() @Type(() => SharingDto) sharing?: SharingDto;
}

export class SearchRequestDto {
  @ApiPropertyOptional({ type: String, maxLength: 5000, description: 'Query text. Empty or absent means every work item the caller can see. Give this or filterId.' }) @IsOptional() @IsString() @Length(0, 5000) query?: string;
  @ApiPropertyOptional({ type: Number, description: 'Run a saved filter the caller can see, with the caller\'s own permissions.' }) @IsOptional() @IsInt() filterId?: number;
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 50 }) @IsOptional() @IsInt() @Min(1) @Max(100) limit: number = 50;
  @ApiPropertyOptional({ type: Number, minimum: 0, maximum: 100000, default: 0 }) @IsOptional() @IsInt() @Min(0) @Max(100000) offset: number = 0;
}
