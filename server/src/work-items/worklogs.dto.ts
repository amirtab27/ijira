import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { DATE_ONLY, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';
import { ItemWorkTypeDto } from './work-items.dto';

export class WorkLogDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) author!: UserSummaryDto | null;
  @ApiProperty({ type: Number, description: 'Minutes; show with the site time settings.' }) timeSpentMinutes!: number;
  @ApiProperty({ type: String, format: 'date-time', description: 'When the work started.' }) startedAt!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Rich text as HTML.' }) description!: string | null;
  @ApiProperty({ type: Boolean, description: 'Show the "edited" mark; updatedAt is its tooltip.' }) edited!: boolean;
  @ApiProperty({ type: Boolean, description: 'The author with Log work, or a holder of Edit all work logs (US-07).' }) canEdit!: boolean;
  @ApiProperty({ type: Boolean }) canDelete!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class WorkLogListDto extends PageInfoDto {
  @ApiProperty({ type: [WorkLogDto] }) items!: WorkLogDto[];
  @ApiProperty({ type: Number, description: 'All time logged on the item, not just this page ("Total logged").' }) totalMinutes!: number;
}

export class WorkLogListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' }) @IsOptional() @IsEnum(['asc', 'desc']) order: 'asc' | 'desc' = 'desc';
}

export class CreateWorkLogDto {
  @ApiProperty({ type: String, example: '1h 30m', description: 'Read with the site time settings; a bare number is hours. Must be above zero: 400 INVALID_DURATION, or a field error for zero.' }) @Trim() @IsString() @Length(1, 40) timeSpent!: string;
  @ApiProperty({ type: String, format: 'date-time', example: '2026-11-02T09:00:00.000Z', description: 'When the work started. Not in the future.' }) @IsDateString() startedAt!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 20000, description: 'Rich text as HTML; sanitised.' }) @IsOptional() @IsString() @Length(0, 20000) description?: string | null;
}

export class UpdateWorkLogDto {
  @ApiPropertyOptional({ type: String, example: '2h' }) @OmitOnly() @Trim() @IsString() @Length(1, 40) timeSpent?: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) @OmitOnly() @IsDateString() startedAt?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 20000 }) @IsOptional() @IsString() @Length(0, 20000) description?: string | null;
}

export class WorkLoggedDto {
  @ApiProperty({ type: WorkLogDto }) workLog!: WorkLogDto;
  @ApiProperty({ type: Number, description: 'The item\'s logged total after this change.' }) timeSpentMinutes!: number;
  @ApiProperty({ type: Number, nullable: true, description: 'The item\'s remaining estimate after this change; null when it has none.' }) remainingEstimateMinutes!: number | null;
}

// ---------- Timesheet (TT-08) ----------

export class TimesheetQueryDto {
  @ApiPropertyOptional({ type: String, example: '2026-10-26', description: 'Any date in the week; weeks run Monday to Sunday in the caller\'s time zone. Defaults to this week.' }) @OmitOnly() @Matches(DATE_ONLY) week?: string;
}

export class TimesheetCellDto {
  @ApiProperty({ type: Number, description: 'Minutes logged on that day.' }) minutes!: number;
  @ApiProperty({ type: Number, description: 'Number of work logs behind it.' }) count!: number;
}

export class TimesheetRowDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: [TimesheetCellDto], description: 'Seven cells, Monday first.' }) cells!: TimesheetCellDto[];
  @ApiProperty({ type: Number }) totalMinutes!: number;
  @ApiProperty({ type: Boolean, description: 'False when the caller can no longer log work on it: the cells are read-only.' }) canLog!: boolean;
}

export class TimesheetDto {
  @ApiProperty({ type: String, example: '2026-10-26', description: 'The Monday.' }) weekStart!: string;
  @ApiProperty({ type: [String], description: 'The seven dates, Monday first.' }) days!: string[];
  @ApiProperty({ type: String, example: 'Europe/London' }) timeZone!: string;
  @ApiProperty({ type: [TimesheetRowDto], description: 'Items by the first day logged in the week, then by key.' }) rows!: TimesheetRowDto[];
  @ApiProperty({ type: [Number], description: 'Minutes per day.' }) dayTotals!: number[];
  @ApiProperty({ type: Number }) weekTotalMinutes!: number;
  @ApiProperty({ type: Number, description: 'Weekly capacity in minutes (P-31, default 40 hours).' }) capacityMinutes!: number;
}

export class MyWorkLogsQueryDto {
  @ApiProperty({ type: String, example: '2026-10-26', description: 'First day, in the caller\'s time zone.' }) @Matches(DATE_ONLY) from!: string;
  @ApiProperty({ type: String, example: '2026-10-26', description: 'Last day, inclusive. At most 31 days.' }) @Matches(DATE_ONLY) to!: string;
  @ApiPropertyOptional({ type: String, example: 'PTB-3' }) @OmitOnly() @Matches(/^[A-Za-z]{2,10}-\d{1,9}$/) itemKey?: string;
}

export class MyWorkLogDto extends WorkLogDto {
  @ApiProperty({ type: String }) itemKey!: string;
  @ApiProperty({ type: String }) itemSummary!: string;
  @ApiProperty({ type: String, example: '2026-10-26', description: 'The day it belongs to in the caller\'s time zone.' }) day!: string;
}

export class MyWorkLogListDto {
  @ApiProperty({ type: [MyWorkLogDto] }) items!: MyWorkLogDto[];
}

