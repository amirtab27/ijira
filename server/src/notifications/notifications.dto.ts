import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { IsEnum } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';

export const NOTIFICATION_EVENTS = ['mentioned', 'assigned', 'commented', 'status_changed', 'assignee_changed', 'unassigned', 'updated', 'work_logged'] as const;
export type NotificationEvent = (typeof NOTIFICATION_EVENTS)[number];
export const NOTIFICATION_TABS = ['direct', 'watching'] as const;

class NotificationItemTypeDto {
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: String }) icon!: string;
  @ApiProperty({ type: String }) color!: string;
}

export class NotificationItemDto {
  @ApiProperty({ type: String, example: 'PTB-61' }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: NotificationItemTypeDto }) workType!: NotificationItemTypeDto;
}

export class NotificationDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ enum: NOTIFICATION_TABS, enumName: 'NotificationTab' }) tab!: 'direct' | 'watching';
  @ApiProperty({
    enum: NOTIFICATION_EVENTS,
    enumName: 'NotificationEvent',
    description: 'mentioned and assigned are Direct; commented, status_changed, assignee_changed, unassigned, updated and work_logged are Watching (notification-panel.md section 4).',
  })
  event!: NotificationEvent;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) actor!: UserSummaryDto | null;
  @ApiProperty({ type: NotificationItemDto, nullable: true }) workItem!: NotificationItemDto | null;
  @ApiProperty({ type: String, nullable: true, description: 'Plain text of the comment for mentioned and commented; mentions appear as "@name".' }) excerpt!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'For the permalink anchor.' }) commentId!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'status_changed: the new status name.' }) status!: string | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true, description: 'assignee_changed: the new assignee.' }) assignee!: UserSummaryDto | null;
  @ApiProperty({ type: [String], description: 'updated: the fields changed, as in work item history.' }) fields!: string[];
  @ApiProperty({ type: Number, nullable: true, description: 'work_logged: minutes logged; format with the site time settings.' }) minutes!: number | null;
  @ApiProperty({ type: Boolean }) read!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class NotificationListDto extends PageInfoDto {
  @ApiProperty({ type: [NotificationDto], description: 'Newest first.' }) items!: NotificationDto[];
}

export class UnreadCountsDto {
  @ApiProperty({ type: Number }) direct!: number;
  @ApiProperty({ type: Number }) watching!: number;
  @ApiProperty({ type: Number, description: 'The bell\'s badge.' }) total!: number;
}

export class ListNotificationsQueryDto extends PageQueryDto {
  @ApiProperty({ enum: NOTIFICATION_TABS, enumName: 'NotificationTab' }) @IsEnum(NOTIFICATION_TABS) tab!: 'direct' | 'watching';
  @ApiPropertyOptional({ type: Boolean, default: false }) @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() unreadOnly: boolean = false;
}
