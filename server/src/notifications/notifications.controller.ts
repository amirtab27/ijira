import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { ListNotificationsQueryDto, NotificationListDto, UnreadCountsDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ operationId: 'listNotifications', summary: 'One tab of the caller\'s notifications, newest first (NT-01)' })
  @ApiOkResponse({ type: NotificationListDto })
  @ApiErrors(400, 401)
  list(@Query() query: ListNotificationsQueryDto, @CurrentUser() user: AuthUser): Promise<NotificationListDto> {
    return this.notifications.list(query, user);
  }

  @Get('unread-counts')
  @ApiOperation({ operationId: 'getUnreadNotificationCounts', summary: 'Unread per tab and in total, for the bell. Poll at most every 30 s' })
  @ApiOkResponse({ type: UnreadCountsDto })
  @ApiErrors(401)
  counts(@CurrentUser() user: AuthUser): Promise<UnreadCountsDto> {
    return this.notifications.counts(user);
  }

  @Post('read-all')
  @HttpCode(204)
  @ApiOperation({ operationId: 'markAllNotificationsRead', summary: 'Mark both tabs read' })
  @ApiNoContentResponse()
  @ApiErrors(401)
  async readAll(@CurrentUser() user: AuthUser): Promise<void> {
    await this.notifications.markAllRead(user);
  }

  @Post(':id/read')
  @HttpCode(204)
  @ApiOperation({ operationId: 'markNotificationRead', summary: 'Mark one read. Safe to repeat' })
  @ApiNoContentResponse()
  @ApiErrors(401, 404)
  async read(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.notifications.markRead(id, user);
  }
}
