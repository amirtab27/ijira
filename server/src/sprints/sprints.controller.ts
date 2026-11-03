import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { PageQueryDto } from '../common/pagination';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { SettingsService } from '../settings/settings.service';
import { PlanningService } from './planning.service';
import {
  BacklogSectionDto,
  CompletePreviewDto,
  CompleteResultDto,
  CompleteSprintDto,
  CreateSprintDto,
  MoveToSprintDto,
  ParallelSprintsDto,
  PlanningDto,
  ShareSprintDto,
  SprintDto,
  SprintEndDto,
  SprintEndQueryDto,
  SprintListDto,
  SprintListQueryDto,
  SprintPlacementDto,
  StartSprintDto,
  UpdateSprintDto,
  MovedDto,
} from './sprints.dto';
import { SprintsService } from './sprints.service';

@ApiTags('sprints')
@Controller()
export class SprintsController {
  constructor(
    private readonly sprints: SprintsService,
    private readonly planning: PlanningService,
    private readonly settings: SettingsService,
  ) {}

  @Get('boards/:id/planning')
  @ApiOperation({
    operationId: 'getBoardPlanning',
    summary: 'The Scrum Backlog tab: active and future sprint sections, then the backlog (SC-01 to SC-05)',
    description:
      'Sprint sections carry header data (dates, goal, owner board, totals by category in the board\'s estimation statistic, assignees) and their rows. Rows are level-0 items with their sub-tasks nested (A-06); epics are never rows. The backlog is the first page; page on with GET /boards/{id}/planning/backlog. 409 NOT_A_SCRUM_BOARD.',
  })
  @ApiOkResponse({ type: PlanningDto })
  @ApiErrors(400, 401, 403, 404, 409)
  view(@Param('id', IdParamPipe) id: number, @Query() query: PageQueryDto, @CurrentUser() user: AuthUser): Promise<PlanningDto> {
    return this.planning.view(id, user, query.limit);
  }

  @Get('boards/:id/planning/backlog')
  @ApiOperation({ operationId: 'getBoardBacklogPage', summary: 'Further pages of the Scrum backlog section' })
  @ApiOkResponse({ type: BacklogSectionDto })
  @ApiErrors(400, 401, 403, 404, 409)
  backlog(@Param('id', IdParamPipe) id: number, @Query() query: PageQueryDto, @CurrentUser() user: AuthUser): Promise<BacklogSectionDto> {
    return this.planning.backlog(id, query.cursor, query.limit, user);
  }

  @Get('boards/:id/sprints')
  @ApiOperation({ operationId: 'listBoardSprints', summary: 'Sprints visible to a board, newest first; state=closed gives the completed ones (SC-17)' })
  @ApiOkResponse({ type: SprintListDto })
  @ApiErrors(400, 401, 403, 404)
  list(@Param('id', IdParamPipe) id: number, @Query() query: SprintListQueryDto, @CurrentUser() user: AuthUser): Promise<SprintListDto> {
    return this.sprints.list(id, query, user);
  }

  @Post('boards/:id/sprints')
  @ApiOperation({
    operationId: 'createSprint',
    summary: 'Create a future sprint named by the pattern, such as "PTB Sprint 4" (SC-06, A-11). Manage sprints',
    description: 'Appears as the last future sprint. 409 NOT_A_SCRUM_BOARD.',
  })
  @ApiCreatedResponse({ type: SprintDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('id', IdParamPipe) id: number, @Body() body: CreateSprintDto, @CurrentUser() user: AuthUser): Promise<SprintDto> {
    return this.sprints.create(id, body, user);
  }

  @Get('boards/:id/sprint-end')
  @ApiOperation({
    operationId: 'getSprintEndDate',
    summary: 'End date for a duration preset: the last working day of the n-th week (SC-08, P-49)',
    description: 'Uses the board\'s working days (Monday to Friday by default) and non-working dates.',
  })
  @ApiOkResponse({ type: SprintEndDto })
  @ApiErrors(400, 401, 403, 404)
  end(@Param('id', IdParamPipe) id: number, @Query() query: SprintEndQueryDto, @CurrentUser() user: AuthUser): Promise<SprintEndDto> {
    return this.sprints.endDate(id, query.start, query.weeks, user);
  }

  @Post('boards/:id/sprint-items')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'moveItemsToSprint',
    summary: 'Move work items between sprints and the backlog (SC-05). Manage sprints only (P-50)',
    description:
      'sprintId null is the backlog. Level-0 items only: 409 MOVE_PARENT_INSTEAD for a sub-task, EPIC_NOT_PLANNABLE for an epic, ITEM_ARCHIVED, SPRINT_STATE for a completed sprint. An item is in one open sprint at a time, so moving removes it from the previous one. Reordering inside a list is POST /work-items/{key}/rank and needs only Edit work items.',
  })
  @ApiOkResponse({ type: MovedDto })
  @ApiErrors(400, 401, 403, 404, 409)
  moveItems(@Param('id', IdParamPipe) id: number, @Body() body: MoveToSprintDto, @CurrentUser() user: AuthUser): Promise<MovedDto> {
    return this.sprints.moveItems(id, body, user);
  }

  @Get('sprints/:id')
  @ApiOperation({ operationId: 'getSprint', summary: 'A sprint, completed ones included (SC-17)' })
  @ApiOkResponse({ type: SprintDto })
  @ApiErrors(401, 403, 404)
  get(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<SprintDto> {
    return this.sprints.get(id, user);
  }

  @Patch('sprints/:id')
  @ApiOperation({
    operationId: 'updateSprint',
    summary: 'Edit name, goal and dates (SC-03). The owner board only (P-51)',
    description: 'On an active sprint the start date is read-only. Both dates are optional on a future sprint. 409 SPRINT_STATE.',
  })
  @ApiOkResponse({ type: SprintDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateSprintDto, @CurrentUser() user: AuthUser): Promise<SprintDto> {
    return this.sprints.update(id, body, user);
  }

  @Post('sprints/:id/position')
  @HttpCode(200)
  @ApiOperation({ operationId: 'placeSprint', summary: 'Move a future sprint to the top or bottom of the future sprints (SC-03)' })
  @ApiOkResponse({ type: SprintDto })
  @ApiErrors(400, 401, 403, 404, 409)
  place(@Param('id', IdParamPipe) id: number, @Body() body: SprintPlacementDto, @CurrentUser() user: AuthUser): Promise<SprintDto> {
    return this.sprints.place(id, body.placement, user);
  }

  @Delete('sprints/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteSprint', summary: 'Delete a future sprint; its items return to the backlog (SC-03). The owner board only' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.sprints.remove(id, user);
  }

  @Post('sprints/:id/share')
  @HttpCode(200)
  @ApiOperation({ operationId: 'shareSprint', summary: 'Share a sprint with another Scrum board (SC-07). The owner board only' })
  @ApiOkResponse({ type: SprintDto })
  @ApiErrors(400, 401, 403, 404, 409)
  share(@Param('id', IdParamPipe) id: number, @Body() body: ShareSprintDto, @CurrentUser() user: AuthUser): Promise<SprintDto> {
    return this.sprints.share(id, body, user);
  }

  @Delete('sprints/:id/share/:boardId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'unshareSprint', summary: 'Stop sharing a sprint with a board' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async unshare(@Param('id', IdParamPipe) id: number, @Param('boardId', IdParamPipe) boardId: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.sprints.unshare(id, boardId, user);
  }

  @Post('sprints/:id/start')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'startSprint',
    summary: 'Start a future sprint (SC-08, SC-09). Manage sprints on the owner board or a sharing board (P-51)',
    description: 'Dates are required and the end is after the start. With parallel sprints off a second start is refused: 409 SPRINT_ALREADY_ACTIVE. 409 SPRINT_STATE.',
  })
  @ApiOkResponse({ type: SprintDto })
  @ApiErrors(400, 401, 403, 404, 409)
  start(@Param('id', IdParamPipe) id: number, @Body() body: StartSprintDto, @CurrentUser() user: AuthUser): Promise<SprintDto> {
    return this.sprints.start(id, body, user);
  }

  @Get('sprints/:id/complete-preview')
  @ApiOperation({
    operationId: 'getCompleteSprintPreview',
    summary: 'What completing would do: counts, open items, blockers and destinations (SC-15, SC-16)',
    description: 'Only items in the completing board\'s last column count as complete (P-07). boardId names the sharing board completing it. blockedBy lists open sub-tasks whose parent is already in the last column (P-09, P-19).',
  })
  @ApiOkResponse({ type: CompletePreviewDto })
  @ApiErrors(400, 401, 403, 404, 409)
  preview(@Param('id', IdParamPipe) id: number, @Query('boardId') boardId: string | undefined, @CurrentUser() user: AuthUser): Promise<CompletePreviewDto> {
    return this.sprints.completePreview(id, boardId ? Number(boardId) : undefined, user);
  }

  @Post('sprints/:id/complete')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'completeSprint',
    summary: 'Complete an active sprint (SC-15, SC-16, P-09)',
    description:
      'Open level-0 items move, with their sub-tasks, to the destination (backlog, a sprint, or a new sprint named by the pattern); finished items stay in the closed sprint (SC-17). On a shared sprint only the completing board\'s items move. 409 SPRINT_HAS_OPEN_SUBTASKS with details.subtasks while an open sub-task has a parent in the last column. 400 when open items exist and no destination is given.',
  })
  @ApiOkResponse({ type: CompleteResultDto })
  @ApiErrors(400, 401, 403, 404, 409)
  complete(@Param('id', IdParamPipe) id: number, @Body() body: CompleteSprintDto, @CurrentUser() user: AuthUser): Promise<CompleteResultDto> {
    return this.sprints.complete(id, body, user);
  }

  @Put('settings/parallel-sprints')
  @RequireSiteRole('admin')
  @ApiTags('settings')
  @ApiOperation({ operationId: 'setParallelSprints', summary: 'Allow or forbid several active sprints per board (SC-09, A-12). Site admins only' })
  @ApiOkResponse({ type: ParallelSprintsDto })
  @ApiErrors(400, 401, 403)
  async setParallel(@Body() body: ParallelSprintsDto, @CurrentUser() user: AuthUser): Promise<ParallelSprintsDto> {
    return { enabled: await this.settings.setParallelSprints(body.enabled, user.id) };
  }
}
