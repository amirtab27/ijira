import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import {
  CreateWorkLogDto,
  MyWorkLogListDto,
  MyWorkLogsQueryDto,
  TimesheetDto,
  TimesheetQueryDto,
  UpdateWorkLogDto,
  WorkLoggedDto,
  WorkLogListDto,
  WorkLogListQueryDto,
} from './worklogs.dto';
import { WorkLogsService } from './worklogs.service';

@ApiTags('work-logs')
@Controller()
export class WorkLogsController {
  constructor(private readonly logs: WorkLogsService) {}

  @Get('work-items/:key/worklogs')
  @ApiOperation({ operationId: 'listWorkLogs', summary: 'The Work log tab, newest first by default, with the total logged (TT-05)' })
  @ApiOkResponse({ type: WorkLogListDto })
  @ApiErrors(400, 401, 403, 404)
  list(@Param('key') key: string, @Query() query: WorkLogListQueryDto, @CurrentUser() user: AuthUser): Promise<WorkLogListDto> {
    return this.logs.list(key, query, user);
  }

  @Post('work-items/:key/worklogs')
  @ApiOperation({
    operationId: 'logWork',
    summary: 'Log work (TT-04). Needs Log work',
    description:
      'Spent goes up by the time and remaining estimate comes down by it, never below zero. Returns the log and the item\'s new totals. 400 INVALID_DURATION; a zero time or a start in the future is a field error. Watchers get a work_logged notification. 409 ITEM_ARCHIVED.',
  })
  @ApiCreatedResponse({ type: WorkLoggedDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('key') key: string, @Body() body: CreateWorkLogDto, @CurrentUser() user: AuthUser): Promise<WorkLoggedDto> {
    return this.logs.create(key, body, user);
  }

  @Patch('worklogs/:id')
  @ApiOperation({
    operationId: 'updateWorkLog',
    summary: 'Edit a work log: your own with Log work, anyone\'s with Edit all work logs (TT-06)',
    description: 'Remaining moves by the opposite of the change, never below zero. Recorded in history as field work_log, old minutes to new minutes.',
  })
  @ApiOkResponse({ type: WorkLoggedDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateWorkLogDto, @CurrentUser() user: AuthUser): Promise<WorkLoggedDto> {
    return this.logs.update(id, body, user);
  }

  @Delete('worklogs/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteWorkLog', summary: 'Delete a work log, with the same rights as editing it (TT-06)', description: 'The time is removed from the total and added back to the remaining estimate. Recorded in history.' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.logs.remove(id, user);
  }

  @Get('me/timesheet')
  @ApiOperation({
    operationId: 'getMyTimesheet',
    summary: 'My timesheet: a week of my work logs by item and day (TT-08)',
    description: 'Days are in the caller\'s time zone (N-TZ), Monday to Sunday. Quick add and edits are the work log endpoints.',
  })
  @ApiOkResponse({ type: TimesheetDto })
  @ApiErrors(400, 401)
  timesheet(@Query() query: TimesheetQueryDto, @CurrentUser() user: AuthUser): Promise<TimesheetDto> {
    return this.logs.timesheet(query, user);
  }

  @Get('me/worklogs')
  @ApiOperation({ operationId: 'listMyWorkLogs', summary: 'My work logs for a date range, for the timesheet cell popover (TT-08)', description: 'At most 31 days and 500 logs.' })
  @ApiOkResponse({ type: MyWorkLogListDto })
  @ApiErrors(400, 401)
  mine(@Query() query: MyWorkLogsQueryDto, @CurrentUser() user: AuthUser): Promise<MyWorkLogListDto> {
    return this.logs.myLogs(query, user);
  }
}
