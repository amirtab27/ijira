import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { PageQueryDto } from '../common/pagination';
import { ItemActionsService } from './item-actions.service';
import {
  ChildListDto,
  CloneWorkItemDto,
  ConvertWorkItemDto,
  CreateWorkItemDto,
  DeleteImpactDto,
  HistoryListDto,
  HistoryQueryDto,
  MoveWorkItemDto,
  UpdateWorkItemDto,
  WorkItemDto,
} from './work-items.dto';
import { WorkItemsService } from './work-items.service';

@ApiTags('work-items')
@Controller('spaces/:spaceKey/work-items')
export class SpaceWorkItemsController {
  constructor(private readonly items: WorkItemsService) {}

  @Post()
  @ApiOperation({
    operationId: 'createWorkItem',
    summary: 'Create a work item (WI-04, WI-02, WI-01)',
    description:
      'Needs Create work items. The key is the space key and the next number. Status starts at the type\'s workflow initial status; reporter, priority and assignee default as the space and its components say. The creator becomes a watcher (P-36). ' +
      '400 INVALID_HIERARCHY (WI-01), REQUIRED_FIELD_MISSING (the type\'s screen marks the field required), USER_NOT_ASSIGNABLE, INVALID_DURATION. 409 SPACE_ARCHIVED.',
  })
  @ApiCreatedResponse({ type: WorkItemDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('spaceKey') spaceKey: string, @Body() body: CreateWorkItemDto, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.items.create(spaceKey.toUpperCase(), body, user);
  }
}

@ApiTags('work-items')
@Controller('work-items/:key')
export class WorkItemsController {
  constructor(
    private readonly items: WorkItemsService,
    private readonly actions: ItemActionsService,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'getWorkItem',
    summary: 'The work item view (U-WIV)',
    description:
      'An old key (after a move) answers with the item under its current key and movedFrom set, so the client can redirect and show the banner (WI-02). Archived items are returned with archived true. A deleted item, or one in a space the caller cannot see, is 404.',
  })
  @ApiOkResponse({ type: WorkItemDto })
  @ApiErrors(401, 403, 404)
  get(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.items.get(key, user);
  }

  @Patch()
  @ApiOperation({
    operationId: 'updateWorkItem',
    summary: 'Edit fields in place (U-FLD)',
    description:
      'Send only what changes; null clears a field that may be empty. Needs Edit work items, and Assign work items for assigneeId. Status changes go through transitions, the type through convert or move, and resolution only follows status (P-07). ' +
      'Each changed field is written to history. 409 ITEM_ARCHIVED, SPACE_ARCHIVED. 400 as for create.',
  })
  @ApiOkResponse({ type: WorkItemDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('key') key: string, @Body() body: UpdateWorkItemDto, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.items.update(key, body, user);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteWorkItem',
    summary: 'Delete a work item (needs Delete work items)',
    description: 'Soft delete. Its sub-tasks are deleted too; an epic\'s children stay and lose their parent. The key is never reused (WI-02). Ask delete-impact first for the confirmation text.',
  })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<void> {
    await this.actions.remove(key, user);
  }

  @Get('delete-impact')
  @ApiOperation({ operationId: 'getWorkItemDeleteImpact', summary: 'What deleting would take with it: "Its {n} sub-tasks are deleted too."' })
  @ApiOkResponse({ type: DeleteImpactDto })
  @ApiErrors(401, 403, 404)
  deleteImpact(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<DeleteImpactDto> {
    return this.actions.deleteImpact(key, user);
  }

  @Get('children')
  @ApiOperation({ operationId: 'listWorkItemChildren', summary: 'Subtasks or child work items, in rank order, with the "{n} of {m} done" progress (P-07)' })
  @ApiOkResponse({ type: ChildListDto })
  @ApiErrors(400, 401, 403, 404)
  children(@Param('key') key: string, @Query() query: PageQueryDto, @CurrentUser() user: AuthUser): Promise<ChildListDto> {
    return this.items.children(key, query, user);
  }

  @Get('history')
  @ApiOperation({ operationId: 'listWorkItemHistory', summary: 'Who changed what and when, with old and new values (WI-10)', description: 'Creation is the first entry, so history is never empty.' })
  @ApiOkResponse({ type: HistoryListDto })
  @ApiErrors(400, 401, 403, 404)
  history(@Param('key') key: string, @Query() query: HistoryQueryDto, @CurrentUser() user: AuthUser): Promise<HistoryListDto> {
    return this.items.history(key, query, user);
  }

  @Post('clone')
  @ApiOperation({
    operationId: 'cloneWorkItem',
    summary: 'Clone (item menu)',
    description: 'Needs Create work items. Copies the fields, restarts at the initial status and makes a "clones" link to the original. Optionally copies sub-tasks and other links.',
  })
  @ApiCreatedResponse({ type: WorkItemDto })
  @ApiErrors(400, 401, 403, 404, 409)
  clone(@Param('key') key: string, @Body() body: CloneWorkItemDto, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.actions.clone(key, body, user);
  }

  @Post('move')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'moveWorkItem',
    summary: 'Move to another space or work type (item menu)',
    description:
      'Needs Delete work items in the source and Create work items in the target. A new space gives a new key; the old key keeps working (WI-02). Sub-tasks move along. Components, versions and, for an epic, the children\'s parent link are dropped; priority maps by name. ' +
      '409 STATUS_REQUIRED, MOVE_PARENT_INSTEAD (a sub-task), ITEM_ARCHIVED. 400 INVALID_HIERARCHY.',
  })
  @ApiOkResponse({ type: WorkItemDto })
  @ApiErrors(400, 401, 403, 404, 409)
  move(@Param('key') key: string, @Body() body: MoveWorkItemDto, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.actions.move(key, body, user);
  }

  @Post('convert')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'convertWorkItem',
    summary: 'Convert to sub-task or to a standard item (item menu)',
    description: 'Needs Edit work items. Epics cannot be converted (400 INVALID_HIERARCHY). 409 HAS_SUBTASKS, STATUS_REQUIRED.',
  })
  @ApiOkResponse({ type: WorkItemDto })
  @ApiErrors(400, 401, 403, 404, 409)
  convert(@Param('key') key: string, @Body() body: ConvertWorkItemDto, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.actions.convert(key, body, user);
  }

  @Post('archive')
  @HttpCode(200)
  @ApiOperation({ operationId: 'archiveWorkItem', summary: 'Archive (needs Delete work items, P-43)', description: 'Archived items leave boards, lists and search; the URL still opens.' })
  @ApiOkResponse({ type: WorkItemDto })
  @ApiErrors(401, 403, 404, 409)
  archive(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.actions.archive(key, user);
  }

  @Post('restore')
  @HttpCode(200)
  @ApiOperation({ operationId: 'restoreWorkItem', summary: 'Restore an archived item from its banner (needs Delete work items, P-43)', description: '409 ITEM_NOT_ARCHIVED.' })
  @ApiOkResponse({ type: WorkItemDto })
  @ApiErrors(401, 403, 404, 409)
  restore(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<WorkItemDto> {
    return this.actions.restore(key, user);
  }
}
