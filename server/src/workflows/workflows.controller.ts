import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { PageQueryDto } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { SpaceAccess } from '../spaces/space-access.service';
import { StatusesService } from './statuses.service';
import { TransitionsService } from './transitions.service';
import {
  AvailableTransitionListDto,
  CopyWorkflowDto,
  CreateStatusDto,
  CreateWorkflowDto,
  ExecuteTransitionDto,
  ListStatusesQueryDto,
  MigrationImpactDto,
  PublishWorkflowDto,
  ResolutionListDto,
  SaveDraftDto,
  SetWorkTypeWorkflowDto,
  StatusDto,
  StatusListDto,
  StatusUsageDto,
  TransitionResultDto,
  UpdateStatusDto,
  UpdateWorkflowDto,
  WorkflowDto,
  WorkflowListDto,
  WorkTypeWorkflowImpactDto,
} from './workflows.dto';
import { WorkflowsService } from './workflows.service';

@ApiTags('statuses')
@Controller('statuses')
export class StatusesController {
  constructor(private readonly statuses: StatusesService) {}

  @Get()
  @ApiOperation({ operationId: 'listStatuses', summary: 'Site-wide statuses (WF-02), by category then name. Any signed-in user; usage for site admins' })
  @ApiOkResponse({ type: StatusListDto })
  @ApiErrors(400, 401, 403)
  list(@Query() query: ListStatusesQueryDto, @CurrentUser() user: AuthUser): Promise<StatusListDto> {
    return this.statuses.list(query, user);
  }

  @Post()
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'createStatus', summary: 'Create a status. Not final unless asked (P-21). Site admins only' })
  @ApiCreatedResponse({ type: StatusDto })
  @ApiErrors(400, 401, 403, 409)
  create(@Body() body: CreateStatusDto, @CurrentUser() user: AuthUser): Promise<StatusDto> {
    return this.statuses.create(body, user.id);
  }

  @Get(':id/usage')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'getStatusUsage', summary: 'What uses a status, for the confirmations before a flag change or delete. Site admins only' })
  @ApiOkResponse({ type: StatusUsageDto })
  @ApiErrors(401, 403, 404)
  usage(@Param('id', IdParamPipe) id: number): Promise<StatusUsageDto> {
    return this.statuses.usage(id);
  }

  @Patch(':id')
  @RequireSiteRole('admin')
  @ApiOperation({
    operationId: 'updateStatus',
    summary: 'Rename, recategorise or change the final flag. Site admins only',
    description:
      'Changing isFinal recalculates at once: items in the status gain or lose resolution, dated now, with history (P-24). Only a Done-category status can be final; moving a final one out of Done is 409 FINAL_STATUS_CATEGORY (provisional rule).',
  })
  @ApiOkResponse({ type: StatusDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateStatusDto, @CurrentUser() user: AuthUser): Promise<StatusDto> {
    return this.statuses.update(id, body, user.id);
  }

  @Delete(':id')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteStatus', summary: 'Delete a status no workflow or item uses (409 STATUS_IN_USE otherwise). Site admins only' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(401, 403, 404, 409)
  delete(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    return this.statuses.delete(id, user.id);
  }
}

@ApiTags('statuses')
@Controller('resolutions')
export class ResolutionsController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @Get()
  @ApiOperation({ operationId: 'listResolutions', summary: 'Resolution values (A-09). Any signed-in user' })
  @ApiOkResponse({ type: ResolutionListDto })
  @ApiErrors(401, 403)
  async list(): Promise<ResolutionListDto> {
    return { items: await this.db.selectFrom('resolutions').select(['id', 'name']).where('deleted_at', 'is', null).orderBy('position').execute() };
  }
}

@ApiTags('workflows')
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get()
  @ApiOperation({ operationId: 'listWorkflows', summary: 'All workflows, A to Z. Any signed-in user; editing is for site admins' })
  @ApiOkResponse({ type: WorkflowListDto })
  @ApiErrors(400, 401, 403)
  list(@Query() query: PageQueryDto, @CurrentUser() user: AuthUser): Promise<WorkflowListDto> {
    return this.workflows.list(query, user);
  }

  @Post()
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'createWorkflow', summary: 'Create a workflow: unpublished, with a draft holding the start status. Site admins only' })
  @ApiCreatedResponse({ type: WorkflowDto })
  @ApiErrors(400, 401, 403, 409)
  async create(@Body() body: CreateWorkflowDto, @CurrentUser() user: AuthUser): Promise<WorkflowDto> {
    return this.workflows.get(await this.workflows.create(body, user.id), user);
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getWorkflow', summary: 'A workflow: published version, shared draft and uses (WF-03)' })
  @ApiOkResponse({ type: WorkflowDto })
  @ApiErrors(401, 403, 404)
  get(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<WorkflowDto> {
    return this.workflows.get(id, user);
  }

  @Post(':id/copy')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'copyWorkflow', summary: 'Copy a workflow, the locked default included. The copy is published at once. Site admins only' })
  @ApiCreatedResponse({ type: WorkflowDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async copy(@Param('id', IdParamPipe) id: number, @Body() body: CopyWorkflowDto, @CurrentUser() user: AuthUser): Promise<WorkflowDto> {
    return this.workflows.get(await this.workflows.copy(id, body, user.id), user);
  }

  @Patch(':id')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateWorkflow', summary: 'Rename or describe. Applies at once, outside the draft. Site admins only' })
  @ApiOkResponse({ type: WorkflowDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateWorkflowDto, @CurrentUser() user: AuthUser): Promise<WorkflowDto> {
    await this.workflows.update(id, body, user.id);
    return this.workflows.get(id, user);
  }

  @Put(':id/draft')
  @RequireSiteRole('admin')
  @ApiOperation({
    operationId: 'saveWorkflowDraft',
    summary: 'Save the shared draft. Site admins only',
    description: 'Items keep using the published version. 409 WORKFLOW_CHANGED if baseVersion is no longer the published version. 409 WORKFLOW_LOCKED on the default.',
  })
  @ApiOkResponse({ type: WorkflowDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async saveDraft(@Param('id', IdParamPipe) id: number, @Body() body: SaveDraftDto, @CurrentUser() user: AuthUser): Promise<WorkflowDto> {
    await this.workflows.saveDraft(id, body, user.id);
    return this.workflows.get(id, user);
  }

  @Delete(':id/draft')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'discardWorkflowDraft', summary: 'Discard the draft. Site admins only' })
  @ApiNoContentResponse({ description: 'Discarded' })
  @ApiErrors(401, 403, 404, 409)
  discardDraft(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    return this.workflows.discardDraft(id, user.id);
  }

  @Post(':id/draft/impact')
  @RequireSiteRole('admin')
  @HttpCode(200)
  @ApiOperation({ operationId: 'getWorkflowDraftImpact', summary: 'Which items publishing the draft would need to move. Changes nothing. Site admins only' })
  @ApiOkResponse({ type: MigrationImpactDto })
  @ApiErrors(401, 403, 404, 409)
  impact(@Param('id', IdParamPipe) id: number): Promise<MigrationImpactDto> {
    return this.workflows.draftImpact(id);
  }

  @Post(':id/publish')
  @RequireSiteRole('admin')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'publishWorkflow',
    summary: 'Publish the draft, moving items per the mappings (WF-06). All or nothing. Site admins only',
    description:
      '400 WORKFLOW_INVALID: no start status, an unreachable status, or a set-resolution rule into a non-final status. 409: WORKFLOW_CHANGED, NO_DRAFT, MIGRATION_REQUIRED (unmapped rows in fieldErrors) or MIGRATION_COUNTS_CHANGED.',
  })
  @ApiOkResponse({ type: WorkflowDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async publish(@Param('id', IdParamPipe) id: number, @Body() body: PublishWorkflowDto, @CurrentUser() user: AuthUser): Promise<WorkflowDto> {
    await this.workflows.publish(id, body, user.id);
    return this.workflows.get(id, user);
  }

  @Delete(':id')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteWorkflow', summary: 'Delete a workflow no work type uses. Site admins only' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(401, 403, 404, 409)
  delete(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    return this.workflows.delete(id, user.id);
  }
}

@ApiTags('workflows')
@Controller('spaces/:key/work-types/:id/workflow')
export class WorkTypeWorkflowController {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly access: SpaceAccess,
  ) {}

  @Post('impact')
  @HttpCode(200)
  @ApiOperation({ operationId: 'getWorkTypeWorkflowImpact', summary: 'Which items changing this work type\'s workflow would need to move. Changes nothing. Administer space' })
  @ApiOkResponse({ type: MigrationImpactDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async impact(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: WorkTypeWorkflowImpactDto, @CurrentUser() user: AuthUser): Promise<MigrationImpactDto> {
    const { space } = await this.access.administer(key, user);
    return this.workflows.schemeImpact(space.id, id, body.workflowId);
  }

  @Put()
  @HttpCode(204)
  @ApiOperation({ operationId: 'setWorkTypeWorkflow', summary: 'Choose the workflow a work type uses, moving its items (WF-06). Administer space' })
  @ApiNoContentResponse({ description: 'Changed' })
  @ApiErrors(400, 401, 403, 404, 409)
  async set(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: SetWorkTypeWorkflowDto, @CurrentUser() user: AuthUser): Promise<void> {
    const { space } = await this.access.administer(key, user);
    await this.workflows.setWorkTypeWorkflow(space.id, id, body, user.id);
  }
}

@ApiTags('work-items')
@Controller('work-items/:key/transitions')
export class TransitionsController {
  constructor(private readonly transitions: TransitionsService) {}

  @Get()
  @ApiOperation({ operationId: 'listTransitions', summary: 'Moves open to the caller from where this item is, for menus and drop zones (WF-04, WF-09)' })
  @ApiOkResponse({ type: AvailableTransitionListDto })
  @ApiErrors(401, 403, 404)
  async list(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<AvailableTransitionListDto> {
    return { items: await this.transitions.available(key, user) };
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'transitionItem',
    summary: 'Move an item along a transition',
    description:
      '409 TRANSITION_NOT_ALLOWED: not available from here. 403 FORBIDDEN: no Transition permission; 403 TRANSITION_CONDITION_FAILED. 400 TRANSITION_VALIDATION_FAILED: a required field or comment is missing, per field. 409 SPACE_ARCHIVED, ITEM_ARCHIVED. Resolution follows P-21.',
  })
  @ApiOkResponse({ type: TransitionResultDto })
  @ApiErrors(400, 401, 403, 404, 409)
  execute(@Param('key') key: string, @Body() body: ExecuteTransitionDto, @CurrentUser() user: AuthUser): Promise<TransitionResultDto> {
    return this.transitions.execute(key, body, user);
  }
}
