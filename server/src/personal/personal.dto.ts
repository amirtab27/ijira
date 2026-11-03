import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { UserSummaryDto } from '../users/users.dto';
import { ItemPriorityDto, ItemStatusDto, ItemWorkTypeDto } from '../work-items/work-items.dto';

export const STAR_KINDS = ['space', 'board', 'filter'] as const;
export type StarKind = (typeof STAR_KINDS)[number];

export class StarDto {
  @ApiProperty({ enum: ['space', 'board', 'filter'], enumName: 'StarKind' }) kind!: 'space' | 'board' | 'filter';
  @ApiProperty({ type: Number, description: 'The space or board id.' }) id!: number;
  @ApiProperty({ type: String, description: 'Space or board name.' }) name!: string;
  @ApiProperty({ type: String, nullable: true, example: 'PTB', description: 'Null for a filter.' }) spaceKey!: string | null;
  @ApiProperty({ type: String, nullable: true }) spaceName!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The space icon (Lucide); null for a filter.' }) spaceIcon!: string | null;
  @ApiProperty({ enum: ['scrum', 'kanban'], enumName: 'BoardType', nullable: true, description: 'Boards only.' }) boardType!: 'scrum' | 'kanban' | null;
}

export class StarListDto {
  @ApiProperty({ type: [StarDto], description: 'Spaces, boards and filters the caller can still see (P-14), most recently starred last.' }) items!: StarDto[];
}

export class RecentItemDto {
  @ApiProperty({ type: String, example: 'PTB-61' }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: ItemPriorityDto, nullable: true }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-11-30' }) dueDate!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) viewedAt!: string;
}

export class RecentItemListDto {
  @ApiProperty({ type: [RecentItemDto], description: 'Most recently viewed first, up to 50. Archived and deleted items are left out.' }) items!: RecentItemDto[];
}

export class RecentSpaceDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) icon!: string;
  @ApiProperty({ type: String, format: 'date-time' }) viewedAt!: string;
}

export class RecentSpaceListDto {
  @ApiProperty({ type: [RecentSpaceDto], description: 'Most recently opened first, up to 20.' }) items!: RecentSpaceDto[];
}

export class LimitQueryDto {
  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 50, default: 50 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit: number = 50;
}
