import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Length } from 'class-validator';
import { EmptyAsAbsent, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';

export class GroupDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Site admins only; null for others (members are never shown outside the admin, user-groups.md section 5).' }) description!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Site admins only.' }) memberCount!: number | null;
}

export class GroupListDto extends PageInfoDto {
  @ApiProperty({ type: [GroupDto] }) items!: GroupDto[];
}

export class GroupListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 100 }) @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100) search?: string;
}

export class CreateGroupDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 60 }) @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @IsString() @Length(0, 200) description?: string | null;
}

export class UpdateGroupDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 60, description: 'Renaming keeps members and shared filters; queries using membersOf("old name") stop matching.' }) @IsOptional() @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @IsString() @Length(0, 200) description?: string | null;
}

export class GroupMemberDto extends UserSummaryDto {
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}

export class GroupMemberListDto extends PageInfoDto {
  @ApiProperty({ type: [GroupMemberDto], description: 'By name. Deactivated people stay members and show with active false, so reactivating restores them.' }) items!: GroupMemberDto[];
}

export class AddMembersDto {
  @ApiProperty({ type: [Number], description: 'Active people. Already members are left as they are.' }) @IsArray() @ArrayMaxSize(200) @IsInt({ each: true }) userIds!: number[];
}

export class GroupDeleteImpactDto {
  @ApiProperty({ type: Number, description: 'Filters shared with the group that become private to their owners on delete (P-58).' }) filters!: number;
}

export class GroupMembersQueryDto extends GroupListQueryDto {}
