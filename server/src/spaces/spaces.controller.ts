import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsInt } from 'class-validator';
import { CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { PersonalService } from '../personal/personal.service';
import { MigrationImpactDto } from '../workflows/workflows.dto';
import { WorkflowsService } from '../workflows/workflows.service';
import { SpaceConfigService } from './space-config.service';
import { SpaceAccess } from './space-access.service';
import {
  AddMembersDto,
  ChangeMemberRoleDto,
  ComponentDto,
  ComponentListDto,
  CreateComponentDto,
  CreatePriorityDto,
  CreateSpaceDto,
  CreateVersionDto,
  CreateWorkTypeDto,
  DeleteRoleQueryDto,
  FieldConfigListDto,
  ListMembersQueryDto,
  ListSpacesQueryDto,
  MemberListDto,
  MoveItemsQueryDto,
  PermissionSchemeDto,
  PriorityDto,
  PriorityListDto,
  RemoveWorkTypeDto,
  ReorderDto,
  RoleDto,
  RoleListDto,
  RoleNameDto,
  RoleNamesDto,
  SpaceDto,
  SpaceFilterOptionsDto,
  SpaceListDto,
  SpaceSettingsSummaryDto,
  UpdateComponentDto,
  UpdateFieldsDto,
  UpdatePermissionsDto,
  UpdatePriorityDto,
  UpdateSpaceDto,
  UpdateVersionDto,
  UpdateWorkTypeDto,
  VersionDto,
  VersionListDto,
  WorkTypeDto,
  WorkTypeListDto,
} from './spaces.dto';
import { SpacesService } from './spaces.service';

class RemoveImpactDto {
  @ApiProperty({ type: Number, description: 'The level-0 type the items would move to.' }) @IsInt() moveItemsTo!: number;
}

@ApiTags('spaces')
@Controller('spaces')
export class SpacesController {
  constructor(
    private readonly spaces: SpacesService,
    private readonly access: SpaceAccess,
    private readonly personal: PersonalService,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'listSpaces',
    summary: 'Space directory (U-DIR): the caller\'s spaces; all for site admins (P-14)',
    description: 'state=archived and state=trash are for site admins, with item counts, for the Spaces admin page.',
  })
  @ApiOkResponse({ type: SpaceListDto })
  @ApiErrors(400, 401, 403)
  list(@Query() query: ListSpacesQueryDto, @CurrentUser() user: AuthUser): Promise<SpaceListDto> {
    return this.spaces.list(query, user);
  }

  @Get('filter-options')
  @ApiOperation({ operationId: 'getSpaceFilterOptions', summary: 'Categories and leads for the directory filters, from visible spaces only (P-14)' })
  @ApiOkResponse({ type: SpaceFilterOptionsDto })
  @ApiErrors(401, 403)
  filterOptions(@CurrentUser() user: AuthUser): Promise<SpaceFilterOptionsDto> {
    return this.spaces.filterOptions(user);
  }

  @Post()
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'createSpace', summary: 'Create a space from the Kanban template (SP-01, SP-02, A-03). Site admins only' })
  @ApiCreatedResponse({ type: SpaceDto })
  @ApiErrors(400, 401, 403, 409)
  create(@Body() body: CreateSpaceDto, @CurrentUser() user: AuthUser): Promise<SpaceDto> {
    return this.spaces.create(body, user);
  }

  @Post('trash/:key/restore')
  @RequireSiteRole('admin')
  @HttpCode(200)
  @ApiOperation({ operationId: 'restoreSpace', summary: 'Restore a space from the trash within 60 days (SP-03). Site admins only' })
  @ApiOkResponse({ type: SpaceDto })
  @ApiErrors(401, 403, 404)
  restore(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<SpaceDto> {
    return this.spaces.restore(key, user);
  }

  @Get(':key')
  @ApiOperation({ operationId: 'getSpace', summary: 'A space, with its boards and the caller\'s permissions in it' })
  @ApiOkResponse({ type: SpaceDto })
  @ApiErrors(401, 403, 404)
  async get(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<SpaceDto> {
    const { space } = await this.access.browse(key, user);
    await this.personal.recordSpaceView(user.id, space.id);
    return this.spaces.getById(space.id, user);
  }

  @Patch(':key')
  @ApiOperation({ operationId: 'updateSpace', summary: 'Details page. Administer space; the key only while there are no items (409 SPACE_KEY_LOCKED)' })
  @ApiOkResponse({ type: SpaceDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async update(@Param('key') key: string, @Body() body: UpdateSpaceDto, @CurrentUser() user: AuthUser): Promise<SpaceDto> {
    const { space } = await this.access.administer(key, user);
    return this.spaces.update(space.id, body, user);
  }

  @Post(':key/archive')
  @RequireSiteRole('admin')
  @HttpCode(200)
  @ApiOperation({ operationId: 'archiveSpace', summary: 'Archive: hidden from members until restored, nothing deleted (SP-03, Q5). Site admins only' })
  @ApiOkResponse({ type: SpaceDto })
  @ApiErrors(401, 403, 404)
  archive(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<SpaceDto> {
    return this.spaces.setArchived(key, true, user);
  }

  @Post(':key/unarchive')
  @RequireSiteRole('admin')
  @HttpCode(200)
  @ApiOperation({ operationId: 'unarchiveSpace', summary: 'Restore an archived space. Site admins only' })
  @ApiOkResponse({ type: SpaceDto })
  @ApiErrors(401, 403, 404)
  unarchive(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<SpaceDto> {
    return this.spaces.setArchived(key, false, user);
  }

  @Delete(':key')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteSpace', summary: 'Move a space to the trash; purged after 60 days (SP-03). Site admins only' })
  @ApiNoContentResponse({ description: 'In the trash' })
  @ApiErrors(401, 403, 404)
  delete(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<void> {
    return this.spaces.trash(key, user);
  }
}

@ApiTags('space-settings')
@Controller('spaces/:key')
export class SpaceConfigController {
  constructor(
    private readonly config: SpaceConfigService,
    private readonly access: SpaceAccess,
    private readonly workflows: WorkflowsService,
  ) {}

  private async admin(key: string, user: AuthUser): Promise<number> {
    return (await this.access.administer(key, user)).space.id;
  }

  private async reader(key: string, user: AuthUser): Promise<number> {
    return (await this.access.browse(key, user)).space.id;
  }

  @Get('settings-summary')
  @ApiOperation({ operationId: 'getSpaceSettingsSummary', summary: 'Summary page of space settings. Administer space' })
  @ApiOkResponse({ type: SpaceSettingsSummaryDto })
  @ApiErrors(401, 403, 404)
  async summary(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<SpaceSettingsSummaryDto> {
    const context = await this.access.browse(key, user);
    this.access.require(context, 'administer_space');
    return this.config.summary(context.space.id);
  }

  // Roles

  @Get('roles')
  @ApiOperation({ operationId: 'listSpaceRoles', summary: 'Space roles (US-06). Browse space' })
  @ApiOkResponse({ type: RoleListDto })
  @ApiErrors(401, 403, 404)
  async roles(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<RoleListDto> {
    return { items: await this.config.roles(await this.reader(key, user)) };
  }

  @Post('roles')
  @ApiOperation({ operationId: 'createSpaceRole', summary: 'Add a custom role, with no permissions to start. Administer space' })
  @ApiCreatedResponse({ type: RoleDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async createRole(@Param('key') key: string, @Body() body: RoleNameDto, @CurrentUser() user: AuthUser): Promise<RoleDto> {
    return this.config.createRole(await this.admin(key, user), body.name, user.id);
  }

  @Patch('roles/:id')
  @ApiOperation({ operationId: 'renameSpaceRole', summary: 'Rename a custom role (409 ROLE_PROTECTED for the defaults). Administer space' })
  @ApiOkResponse({ type: RoleDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async renameRole(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: RoleNameDto, @CurrentUser() user: AuthUser): Promise<RoleDto> {
    return this.config.renameRole(await this.admin(key, user), id, body.name, user.id);
  }

  @Delete('roles/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteSpaceRole', summary: 'Delete a custom role, moving its people (409 ROLE_IN_USE without moveMembersTo). Administer space' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(400, 401, 403, 404, 409)
  async deleteRole(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Query() query: DeleteRoleQueryDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.deleteRole(await this.admin(key, user), id, query.moveMembersTo, user.id);
  }

  // People

  @Get('members')
  @ApiOperation({ operationId: 'listSpaceMembers', summary: 'People page, with emails. Administer space. Pickers use /user-lookup?spaceKey= instead' })
  @ApiOkResponse({ type: MemberListDto })
  @ApiErrors(400, 401, 403, 404)
  async members(@Param('key') key: string, @Query() query: ListMembersQueryDto, @CurrentUser() user: AuthUser): Promise<MemberListDto> {
    const context = await this.access.browse(key, user);
    this.access.require(context, 'administer_space');
    return this.config.members(context.space.id, query);
  }

  @Post('members')
  @HttpCode(204)
  @ApiOperation({ operationId: 'addSpaceMembers', summary: 'Add people with a role, Member by default. Administer space' })
  @ApiNoContentResponse({ description: 'Added' })
  @ApiErrors(400, 401, 403, 404, 409)
  async addMembers(@Param('key') key: string, @Body() body: AddMembersDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.addMembers(await this.admin(key, user), body, user.id);
  }

  @Patch('members/:userId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'changeSpaceMemberRole', summary: 'Change a person\'s role. 409 LAST_SPACE_ADMIN, unless a site admin does it. Administer space' })
  @ApiNoContentResponse({ description: 'Changed' })
  @ApiErrors(400, 401, 403, 404, 409)
  async changeRole(@Param('key') key: string, @Param('userId', IdParamPipe) userId: number, @Body() body: ChangeMemberRoleDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.changeMemberRole(await this.admin(key, user), userId, body.roleId, user);
  }

  @Delete('members/:userId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeSpaceMember', summary: 'Remove a person. 409 LAST_SPACE_ADMIN, unless a site admin does it. Administer space' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors(401, 403, 404, 409)
  async removeMember(@Param('key') key: string, @Param('userId', IdParamPipe) userId: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.removeMember(await this.admin(key, user), userId, user);
  }

  // Permissions

  @Get('permissions')
  @ApiOperation({ operationId: 'getSpacePermissions', summary: 'The space\'s permission scheme (US-07). Administer space' })
  @ApiOkResponse({ type: PermissionSchemeDto })
  @ApiErrors(401, 403, 404)
  async permissions(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<PermissionSchemeDto> {
    const context = await this.access.browse(key, user);
    this.access.require(context, 'administer_space');
    return this.config.permissionScheme(context.space.id);
  }

  @Put('permissions')
  @ApiOperation({ operationId: 'updateSpacePermissions', summary: 'Replace the matrix. Administrator keeps Administer space. Administer space' })
  @ApiOkResponse({ type: PermissionSchemeDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async updatePermissions(@Param('key') key: string, @Body() body: UpdatePermissionsDto, @CurrentUser() user: AuthUser): Promise<PermissionSchemeDto> {
    return this.config.updatePermissions(await this.admin(key, user), body, user.id);
  }

  // Priorities

  @Get('priorities')
  @ApiOperation({ operationId: 'listPriorities', summary: 'Priorities in order, with the default. Browse space' })
  @ApiOkResponse({ type: PriorityListDto })
  @ApiErrors(401, 403, 404)
  async priorities(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<PriorityListDto> {
    return { items: await this.config.priorities(await this.reader(key, user)) };
  }

  @Post('priorities')
  @ApiOperation({ operationId: 'createPriority', summary: 'Add a priority at the bottom. Administer space' })
  @ApiCreatedResponse({ type: PriorityDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async createPriority(@Param('key') key: string, @Body() body: CreatePriorityDto, @CurrentUser() user: AuthUser): Promise<PriorityDto> {
    return this.config.createPriority(await this.admin(key, user), body, user.id);
  }

  @Put('priorities/order')
  @ApiOperation({ operationId: 'reorderPriorities', summary: 'Set the order. Administer space' })
  @ApiOkResponse({ type: PriorityListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async reorderPriorities(@Param('key') key: string, @Body() body: ReorderDto, @CurrentUser() user: AuthUser): Promise<PriorityListDto> {
    return { items: await this.config.reorderPriorities(await this.admin(key, user), body.ids, user.id) };
  }

  @Patch('priorities/:id')
  @ApiOperation({ operationId: 'updatePriority', summary: 'Rename, change icon, or make the default. Administer space' })
  @ApiOkResponse({ type: PriorityDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async updatePriority(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: UpdatePriorityDto, @CurrentUser() user: AuthUser): Promise<PriorityDto> {
    return this.config.updatePriority(await this.admin(key, user), id, body, user.id);
  }

  @Delete('priorities/:id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deletePriority',
    summary: 'Remove a priority. Administer space',
    description: '409 PRIORITY_IN_USE without moveItemsTo when items use it; LAST_PRIORITY; PRIORITY_IS_DEFAULT.',
  })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors(400, 401, 403, 404, 409)
  async deletePriority(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Query() query: MoveItemsQueryDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.deletePriority(await this.admin(key, user), id, query.moveItemsTo, user.id);
  }

  // Work types

  @Get('work-types')
  @ApiOperation({ operationId: 'listWorkTypes', summary: 'Work types with their workflow (the space\'s scheme, WF-06). Browse space' })
  @ApiOkResponse({ type: WorkTypeListDto })
  @ApiErrors(401, 403, 404)
  async workTypes(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<WorkTypeListDto> {
    return { items: await this.config.workTypes(await this.reader(key, user)) };
  }

  @Post('work-types')
  @ApiOperation({ operationId: 'createWorkType', summary: 'Add a level-0 work type on the default workflow (WI-01). Administer space' })
  @ApiCreatedResponse({ type: WorkTypeDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async createWorkType(@Param('key') key: string, @Body() body: CreateWorkTypeDto, @CurrentUser() user: AuthUser): Promise<WorkTypeDto> {
    return this.config.createWorkType(await this.admin(key, user), body, user.id);
  }

  @Patch('work-types/:id')
  @ApiOperation({ operationId: 'updateWorkType', summary: 'Rename, icon, colour, description template. Administer space' })
  @ApiOkResponse({ type: WorkTypeDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async updateWorkType(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: UpdateWorkTypeDto, @CurrentUser() user: AuthUser): Promise<WorkTypeDto> {
    return this.config.updateWorkType(await this.admin(key, user), id, body, user.id);
  }

  @Post('work-types/:id/remove/impact')
  @HttpCode(200)
  @ApiOperation({ operationId: 'getRemoveWorkTypeImpact', summary: 'Which items moving to that type would need status mapping. Changes nothing. Administer space' })
  @ApiOkResponse({ type: MigrationImpactDto })
  @ApiErrors(400, 401, 403, 404)
  async removeImpact(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: RemoveImpactDto, @CurrentUser() user: AuthUser): Promise<MigrationImpactDto> {
    const spaceId = await this.admin(key, user);
    const target = (await this.config.workTypes(spaceId)).find((t) => t.id === body.moveItemsTo && t.level === 0);
    if (!target) return { requiredMappings: [], boards: [] };
    return this.workflows.schemeImpact(spaceId, id, target.workflowId);
  }

  @Post('work-types/:id/remove')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'removeWorkType',
    summary: 'Remove a work type, moving its items to another level-0 type. Administer space',
    description: '409 WORK_TYPE_PROTECTED (Epic, Sub-task), LAST_WORK_TYPE, WORK_TYPE_IN_USE without moveItemsTo, and the mapping errors of publishWorkflow.',
  })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors(400, 401, 403, 404, 409)
  async removeWorkType(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: RemoveWorkTypeDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.removeWorkType(await this.admin(key, user), id, body, user.id);
  }

  @Get('work-types/:id/fields')
  @ApiOperation({ operationId: 'getWorkTypeFields', summary: 'A work type\'s screen: shown fields in order, required flags (U-SET). Browse space' })
  @ApiOkResponse({ type: FieldConfigListDto })
  @ApiErrors(401, 403, 404)
  async fields(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<FieldConfigListDto> {
    return { items: await this.config.fields(await this.reader(key, user), id) };
  }

  @Put('work-types/:id/fields')
  @ApiOperation({ operationId: 'updateWorkTypeFields', summary: 'Set which fields show, their order and which are required. Administer space' })
  @ApiOkResponse({ type: FieldConfigListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async updateFields(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: UpdateFieldsDto, @CurrentUser() user: AuthUser): Promise<FieldConfigListDto> {
    return { items: await this.config.updateFields(await this.admin(key, user), id, body, user.id) };
  }

  // Versions

  @Get('versions')
  @ApiOperation({ operationId: 'listVersions', summary: 'Versions with item counts. Browse space' })
  @ApiOkResponse({ type: VersionListDto })
  @ApiErrors(401, 403, 404)
  async versions(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<VersionListDto> {
    return { items: await this.config.versions(await this.reader(key, user)) };
  }

  @Post('versions')
  @ApiOperation({ operationId: 'createVersion', summary: 'Add a version. Administer space' })
  @ApiCreatedResponse({ type: VersionDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async createVersion(@Param('key') key: string, @Body() body: CreateVersionDto, @CurrentUser() user: AuthUser): Promise<VersionDto> {
    return this.config.createVersion(await this.admin(key, user), body, user.id);
  }

  @Patch('versions/:id')
  @ApiOperation({ operationId: 'updateVersion', summary: 'Edit, release, unrelease, archive. Administer space' })
  @ApiOkResponse({ type: VersionDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async updateVersion(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: UpdateVersionDto, @CurrentUser() user: AuthUser): Promise<VersionDto> {
    return this.config.updateVersion(await this.admin(key, user), id, body, user.id);
  }

  @Delete('versions/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteVersion', summary: 'Delete a version; items lose it, with history. Administer space' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(401, 403, 404, 409)
  async deleteVersion(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.deleteVersion(await this.admin(key, user), id, user.id);
  }

  // Components

  @Get('components')
  @ApiOperation({ operationId: 'listComponents', summary: 'Components with item counts. Browse space' })
  @ApiOkResponse({ type: ComponentListDto })
  @ApiErrors(401, 403, 404)
  async components(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<ComponentListDto> {
    return { items: await this.config.components(await this.reader(key, user)) };
  }

  @Post('components')
  @ApiOperation({ operationId: 'createComponent', summary: 'Add a component. Administer space' })
  @ApiCreatedResponse({ type: ComponentDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async createComponent(@Param('key') key: string, @Body() body: CreateComponentDto, @CurrentUser() user: AuthUser): Promise<ComponentDto> {
    return this.config.createComponent(await this.admin(key, user), body, user.id);
  }

  @Patch('components/:id')
  @ApiOperation({ operationId: 'updateComponent', summary: 'Edit a component. Administer space' })
  @ApiOkResponse({ type: ComponentDto })
  @ApiErrors(400, 401, 403, 404, 409)
  async updateComponent(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @Body() body: UpdateComponentDto, @CurrentUser() user: AuthUser): Promise<ComponentDto> {
    return this.config.updateComponent(await this.admin(key, user), id, body, user.id);
  }

  @Delete('components/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteComponent', summary: 'Delete a component; items lose it, with history. Administer space' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(401, 403, 404, 409)
  async deleteComponent(@Param('key') key: string, @Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.config.deleteComponent(await this.admin(key, user), id, user.id);
  }
}

@ApiTags('space-settings')
@Controller('role-names')
export class RoleNamesController {
  constructor(private readonly config: SpaceConfigService) {}

  @Get()
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'listRoleNames', summary: 'Role names for transition conditions: defaults plus any a space uses. Site admins only' })
  @ApiOkResponse({ type: RoleNamesDto })
  @ApiErrors(401, 403)
  async list(): Promise<RoleNamesDto> {
    return { items: await this.config.roleNames() };
  }
}
