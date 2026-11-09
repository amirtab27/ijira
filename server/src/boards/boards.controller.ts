import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { BacklogDto, BacklogQueryDto, BoardDataDto, BoardDataQueryDto, BoardDto, ColumnPreviewDto, CreateBoardDto, RankDto, ReleaseDto, ReleasePreviewDto, ReleaseResultDto, SaveColumnsDto, UpdateBoardDto } from './boards.dto';
import { BoardsService } from './boards.service';
import { BoardConfigService } from './board-config.service';
import { BoardSettingsDto, FilterImpactDto, FilterImpactRequestDto, SaveCardColorsDto, SaveCardLayoutDto, SaveEstimationDto, SaveQuickFiltersDto, SaveSwimlanesDto, SaveWorkingDaysDto, SetBoardAdminsDto } from './board-settings.dto';

@ApiTags('boards')
@Controller()
export class BoardsController {
  constructor(
    private readonly boards: BoardsService,
    private readonly config: BoardConfigService,
  ) {}

  @Post('spaces/:spaceKey/boards')
  @ApiOperation({
    operationId: 'createBoard',
    summary: 'Create a board (SP-04, P-03). Administer space',
    description:
      'Three default columns, To Do, In Progress and Done, holding the statuses of those names; other statuses are hidden. The filter is the Phase 1 subset (space, type, status, assignee, labels, AND, ORDER BY Rank); 400 INVALID_FILTER carries "Line 1, column 18: expected a value." 409 BOARD_NAME_TAKEN.',
  })
  @ApiCreatedResponse({ type: BoardDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('spaceKey') spaceKey: string, @Body() body: CreateBoardDto, @CurrentUser() user: AuthUser): Promise<BoardDto> {
    return this.boards.create(spaceKey.toUpperCase(), body, user);
  }

  @Get('boards/:id')
  @ApiOperation({ operationId: 'getBoard', summary: 'Board settings and column layout with hidden statuses (WF-07). Browse space' })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors(401, 403, 404)
  get(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<BoardDto> {
    return this.boards.get(id, user);
  }

  @Patch('boards/:id')
  @ApiOperation({
    operationId: 'updateBoard',
    summary: 'Board settings: name, filter, Kanban backlog, sub-filter days, column mode. Administer space',
    description: '409 BOARD_NAME_TAKEN, BACKLOG_NEEDS_TWO_COLUMNS, COLUMN_HOLDS_SEVERAL_STATUSES. 400 INVALID_FILTER.',
  })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateBoardDto, @CurrentUser() user: AuthUser): Promise<BoardDto> {
    return this.boards.update(id, body, user);
  }

  @Delete('boards/:id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteBoard',
    summary: 'Delete a board (P-37). Administer space',
    description: 'Soft delete: the items stay in the space and there is no restore (P-47). 409 LAST_BOARD, BOARD_HAS_ACTIVE_SPRINT.',
  })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.boards.remove(id, user);
  }

  @Put('boards/:id/columns')
  @ApiOperation({
    operationId: 'saveBoardColumns',
    summary: 'Replace the column layout: names, statuses, WIP limits (WF-07, WF-08, WF-10). Administer space',
    description:
      'The response carries `warnings` (the API\'s own sentences) for what the change does. Send the whole layout in order. Simplified mode applies each change at once; Advanced applies once the editor publishes, which is one call. Columns left out are deleted and their statuses become hidden. Pass expectedUpdatedAt to get 409 BOARD_CHANGED if another admin saved first. 409 BACKLOG_NEEDS_TWO_COLUMNS.',
  })
  @ApiOkResponse({ type: BoardDto })
  @ApiErrors(400, 401, 403, 404, 409)
  saveColumns(@Param('id', IdParamPipe) id: number, @Body() body: SaveColumnsDto, @CurrentUser() user: AuthUser): Promise<BoardDto> {
    return this.boards.saveColumns(id, body, user);
  }

  @Post('boards/:id/columns/preview')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'previewBoardColumns',
    summary: 'The warnings a column change would give, without saving it (configure-columns.md section 5)',
    description: 'Same body as PUT /boards/{id}/columns. Warnings never block: an empty last column, a non-final or final status in the wrong place, items that leave the board (and those in an active sprint), and a changed last column while a sprint runs.',
  })
  @ApiOkResponse({ type: ColumnPreviewDto })
  @ApiErrors(400, 401, 403, 404)
  previewColumns(@Param('id', IdParamPipe) id: number, @Body() body: SaveColumnsDto, @CurrentUser() user: AuthUser): Promise<ColumnPreviewDto> {
    return this.boards.previewColumns(id, body, user);
  }

  @Get('boards/:id/data')
  @ApiOperation({
    operationId: 'getBoardData',
    summary: 'Columns with cards in rank order (KB-02, KB-03, SC-11, SC-12)',
    description:
      'Applies the board filter, leaves out archived items and items in hidden statuses (WF-07). Kanban also leaves out final items resolved more than doneHideDays ago (KB-06, P-20) and last-column items already released. With the Kanban backlog on, the first column is not here. A column returns at most 500 cards (truncated). On a Scrum board it shows the items of one active sprint (sprintId, default the first started), sub-tasks included, and the Kanban-only hiding does not apply. Toolbar search, assignee and filter state and grouping are applied by the client. Subscribe to GET /spaces/{key}/events to refresh.',
  })
  @ApiOkResponse({ type: BoardDataDto })
  @ApiErrors(400, 401, 403, 404)
  data(@Param('id', IdParamPipe) id: number, @Query() query: BoardDataQueryDto, @CurrentUser() user: AuthUser): Promise<BoardDataDto> {
    return this.boards.data(id, user, query.sprintId);
  }

  @Get('boards/:id/backlog')
  @ApiOperation({
    operationId: 'getKanbanBacklog',
    summary: 'Kanban backlog tab (KB-04)',
    description: 'The first column\'s items, ranked and paged, and the board\'s next column as a read-only section. Moving an item onto the board is a transition to moveToStatusId; reordering is POST /work-items/{key}/rank. 409 BACKLOG_DISABLED, NOT_A_KANBAN_BOARD.',
  })
  @ApiOkResponse({ type: BacklogDto })
  @ApiErrors(400, 401, 403, 404, 409)
  backlog(@Param('id', IdParamPipe) id: number, @Query() query: BacklogQueryDto, @CurrentUser() user: AuthUser): Promise<BacklogDto> {
    return this.boards.backlog(id, query, user);
  }

  @Get('boards/:id/release-preview')
  @ApiOperation({ operationId: 'getReleasePreview', summary: 'What Release would take: the last column\'s items. Administer space only (P-46)' })
  @ApiOkResponse({ type: ReleasePreviewDto })
  @ApiErrors(401, 403, 404, 409)
  releasePreview(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<ReleasePreviewDto> {
    return this.boards.releasePreview(id, user);
  }

  @Post('boards/:id/release')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'releaseBoard',
    summary: 'Release the last column to a version (KB-06). Administer space only (P-46)',
    description:
      'Every item in the last column, whatever its status or final flag, gets the version as a fix version, and the version is marked released; the items leave the board and show under Releases. Give versionId or name. 409 NOTHING_TO_RELEASE, NAME_TAKEN, NOT_A_KANBAN_BOARD.',
  })
  @ApiOkResponse({ type: ReleaseResultDto })
  @ApiErrors(400, 401, 403, 404, 409)
  release(@Param('id', IdParamPipe) id: number, @Body() body: ReleaseDto, @CurrentUser() user: AuthUser): Promise<ReleaseResultDto> {
    return this.boards.release(id, body, user);
  }

  // ---------- Board settings page (SC-18 to SC-21) ----------

  @Get('boards/:id/settings')
  @ApiOperation({ operationId: 'getBoardSettings', summary: 'All board settings sections. Administer space or board administrator (SC-18)' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(401, 403, 404)
  settings(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.get(id, user);
  }

  @Put('boards/:id/settings/admins')
  @ApiOperation({ operationId: 'setBoardAdmins', summary: 'Board administrators (SC-18): they open these settings and Configure columns for this board only' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404)
  admins(@Param('id', IdParamPipe) id: number, @Body() body: SetBoardAdminsDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.setAdmins(id, body, user);
  }

  @Post('boards/:id/settings/filter-impact')
  @HttpCode(200)
  @ApiOperation({ operationId: 'getBoardFilterImpact', summary: 'How many active-sprint items would leave the board if this filter were saved (board settings 7.1)' })
  @ApiOkResponse({ type: FilterImpactDto })
  @ApiErrors(400, 401, 403, 404)
  filterImpact(@Param('id', IdParamPipe) id: number, @Body() body: FilterImpactRequestDto, @CurrentUser() user: AuthUser): Promise<FilterImpactDto> {
    return this.config.filterImpact(id, body.filterQuery, user);
  }

  @Put('boards/:id/settings/swimlanes')
  @ApiOperation({ operationId: 'saveBoardSwimlanes', summary: 'Swimlane base and query lanes (SC-19). Scrum boards', description: '400 INVALID_FILTER names the row; names are unique.' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404, 409)
  swimlanes(@Param('id', IdParamPipe) id: number, @Body() body: SaveSwimlanesDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.saveSwimlanes(id, body, user);
  }

  @Put('boards/:id/settings/quick-filters')
  @ApiOperation({ operationId: 'saveBoardQuickFilters', summary: 'Quick filters, up to 20 (SC-19). Buttons on the board and backlog; cards say which they match' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404, 409)
  quickFilters(@Param('id', IdParamPipe) id: number, @Body() body: SaveQuickFiltersDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.saveQuickFilters(id, body, user);
  }

  @Put('boards/:id/settings/card-colors')
  @ApiOperation({ operationId: 'saveBoardCardColors', summary: 'Colour cards by priority, work type, assignee, epic or queries (SC-19)' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404, 409)
  cardColors(@Param('id', IdParamPipe) id: number, @Body() body: SaveCardColorsDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.saveCardColors(id, body, user);
  }

  @Put('boards/:id/settings/card-layout')
  @ApiOperation({ operationId: 'saveBoardCardLayout', summary: 'Up to 3 extra fields per page on cards and rows (SC-19)', description: 'Send only the pages that change. 400 when a page has more than 3 or repeats a field.' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404, 409)
  cardLayout(@Param('id', IdParamPipe) id: number, @Body() body: SaveCardLayoutDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.saveCardLayout(id, body, user);
  }

  @Put('boards/:id/settings/estimation')
  @ApiOperation({ operationId: 'saveBoardEstimation', summary: 'Estimation statistic and time tracking (SC-20). Scrum boards', description: 'Stored estimates do not change; only what is shown. custom_field needs a numeric custom field (arrives with custom fields).' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404, 409)
  estimation(@Param('id', IdParamPipe) id: number, @Body() body: SaveEstimationDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.saveEstimation(id, body, user);
  }

  @Put('boards/:id/settings/working-days')
  @ApiOperation({ operationId: 'saveBoardWorkingDays', summary: 'Working days and non-working dates (SC-21). Scrum boards', description: 'Sprint duration presets use these (P-49).' })
  @ApiOkResponse({ type: BoardSettingsDto })
  @ApiErrors(400, 401, 403, 404, 409)
  workingDays(@Param('id', IdParamPipe) id: number, @Body() body: SaveWorkingDaysDto, @CurrentUser() user: AuthUser): Promise<BoardSettingsDto> {
    return this.config.saveWorkingDays(id, body, user);
  }

  @Post('work-items/:key/rank')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'rankWorkItem',
    summary: 'Put an item between two others (drag ranking; KB-04, SC-05)',
    description: 'Needs Edit work items only (P-50). Neighbours are in the same space. Ranks are space-wide, so a list is ordered by rank among its own items.',
  })
  @ApiOkResponse({ description: 'The new rank.', schema: { type: 'object', properties: { rank: { type: 'string' } }, required: ['rank'] } })
  @ApiErrors(400, 401, 403, 404, 409)
  rank(@Param('key') key: string, @Body() body: RankDto, @CurrentUser() user: AuthUser): Promise<{ rank: string }> {
    return this.boards.rank(key, body, user);
  }
}
