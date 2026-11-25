import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Length, Matches } from 'class-validator';
import { IsEnum } from '../common/dto-helpers';

export const BULK_OPERATIONS = ['status', 'assignee', 'sprint', 'labels', 'priority', 'delete'] as const;
export type BulkOperation = (typeof BULK_OPERATIONS)[number];
export const LABEL_MODES = ['add', 'replace', 'remove'] as const;
export const MAX_BULK = 1000;

export class BulkRequestDto {
  @ApiProperty({ enum: BULK_OPERATIONS, enumName: 'BulkOperation', description: 'The six operations of WI-11 (P-56). Move and Archive are single-item actions.' }) @IsEnum(BULK_OPERATIONS) operation!: BulkOperation;

  @ApiPropertyOptional({ type: [String], maxItems: 1000, description: 'Work items by key. Give this, or query/filterId to take the whole result.', example: ['PTB-1', 'PTB-2'] })
  @IsOptional() @IsArray() @ArrayMaxSize(5000) @Matches(/^[A-Za-z]{2,10}-\d{1,9}$/, { each: true, message: 'each key must be a work item key such as PTB-3' }) keys?: string[];
  @ApiPropertyOptional({ type: String, maxLength: 5000, description: 'Select every result of this query (up to 1,000).' }) @IsOptional() @IsString() @Length(0, 5000) query?: string;
  @ApiPropertyOptional({ type: Number, description: 'Select every result of a saved filter (up to 1,000).' }) @IsOptional() @IsInt() filterId?: number;

  @ApiPropertyOptional({ type: Number, description: 'status: the status to move to, by a transition the workflow allows.' }) @IsOptional() @IsInt() statusId?: number;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'assignee: a person, or null for Unassigned. Must be a member of each item\'s space (P-53).' }) @IsOptional() @IsInt() assigneeId?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'sprint: a future or active sprint, or null for the backlog. Only items in the sprint\'s own space can go there.' }) @IsOptional() @IsInt() sprintId?: number | null;
  @ApiPropertyOptional({ enum: LABEL_MODES, description: 'labels: add to, replace or remove from the existing labels.' }) @IsOptional() @IsEnum(LABEL_MODES) labelMode?: (typeof LABEL_MODES)[number];
  @ApiPropertyOptional({ type: [String], description: 'labels: the labels (no spaces, up to 255 characters each).' }) @IsOptional() @IsArray() @ArrayMaxSize(50) @Matches(/^\S{1,255}$/, { each: true, message: 'each label must be 1 to 255 characters with no spaces' }) labels?: string[];
  @ApiPropertyOptional({ type: Number, description: 'priority: a priority of each item\'s space, matched by id.' }) @IsOptional() @IsInt() priorityId?: number;
}

export class BulkItemResultDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ enum: ['change', 'skip'], description: 'Preview: what would happen.' }) outcome!: 'change' | 'skip';
  @ApiProperty({ type: String, nullable: true, example: 'No permission to edit', description: 'Why it is skipped, in words for the Skipped list.' }) reason!: string | null;
}

export class BulkPreviewDto {
  @ApiProperty({ type: Number, description: 'Selected.' }) total!: number;
  @ApiProperty({ type: Number, description: '"Of {total} selected, {willChange} will be changed and {willSkip} will be skipped."' }) willChange!: number;
  @ApiProperty({ type: Number }) willSkip!: number;
  @ApiProperty({ type: [BulkItemResultDto], description: 'Every selected item, changes first, skipped after, each with its reason.' }) items!: BulkItemResultDto[];
}

export class BulkResultItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ enum: ['changed', 'skipped', 'failed'] }) outcome!: 'changed' | 'skipped' | 'failed';
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
}

export class BulkJobDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ enum: BULK_OPERATIONS, enumName: 'BulkOperation' }) operation!: BulkOperation;
  @ApiProperty({ enum: ['running', 'done', 'failed'] }) status!: 'running' | 'done' | 'failed';
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: Number, description: '"Updating {done} of {total}".' }) done!: number;
  @ApiProperty({ type: Number }) changed!: number;
  @ApiProperty({ type: Number }) skipped!: number;
  @ApiProperty({ type: Number, description: 'Items that were allowed but errored; the reason is in results.' }) failed!: number;
  @ApiProperty({ type: [BulkResultItemDto], description: 'Per-item outcome, once the job has finished; empty while it runs.' }) results!: BulkResultItemDto[];
  @ApiProperty({ type: String, nullable: true, description: 'Set when the whole job failed.' }) error!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) finishedAt!: string | null;
}
