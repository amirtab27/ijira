import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { PageQueryDto } from '../common/pagination';
import { AddMembersDto, CreateGroupDto, GroupDeleteImpactDto, GroupDto, GroupListDto, GroupListQueryDto, GroupMemberListDto, UpdateGroupDto } from './groups.dto';
import { GroupsService } from './groups.service';

@ApiTags('groups')
@Controller('groups')
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Get()
  @ApiOperation({ operationId: 'listGroups', summary: 'User groups. Any signed-in user gets names only, for the sharing picker; site admins also get description and member count (U-GRP)' })
  @ApiOkResponse({ type: GroupListDto })
  @ApiErrors(400, 401)
  list(@Query() query: GroupListQueryDto, @CurrentUser() user: AuthUser): Promise<GroupListDto> {
    return this.groups.list(query, user);
  }

  @Post()
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'createGroup', summary: 'Create a group. Site admins only', description: '409 NAME_TAKEN, ignoring case.' })
  @ApiCreatedResponse({ type: GroupDto })
  @ApiErrors(400, 401, 403, 409)
  create(@Body() body: CreateGroupDto, @CurrentUser() user: AuthUser): Promise<GroupDto> {
    return this.groups.create(body, user);
  }

  @Get(':id')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'getGroup', summary: 'One group. Site admins only' })
  @ApiOkResponse({ type: GroupDto })
  @ApiErrors(401, 403, 404)
  get(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<GroupDto> {
    return this.groups.get(id, user);
  }

  @Patch(':id')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'updateGroup', summary: 'Rename or describe a group. Site admins only' })
  @ApiOkResponse({ type: GroupDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateGroupDto, @CurrentUser() user: AuthUser): Promise<GroupDto> {
    return this.groups.update(id, body, user);
  }

  @Get(':id/delete-impact')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'getGroupDeleteImpact', summary: 'How many filters shared with the group would become private. Site admins only' })
  @ApiOkResponse({ type: GroupDeleteImpactDto })
  @ApiErrors(401, 403, 404)
  impact(@Param('id', IdParamPipe) id: number): Promise<GroupDeleteImpactDto> {
    return this.groups.deleteImpact(id);
  }

  @Delete(':id')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteGroup', summary: 'Delete a group. Filters shared with it become private to their owners (P-58). Site admins only' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.groups.remove(id, user);
  }

  @Get(':id/members')
  @RequireSiteRole('admin')
  @ApiOperation({ operationId: 'listGroupMembers', summary: 'Members of a group. Site admins only; members are never shown elsewhere' })
  @ApiOkResponse({ type: GroupMemberListDto })
  @ApiErrors(400, 401, 403, 404)
  members(@Param('id', IdParamPipe) id: number, @Query() query: PageQueryDto, @Query('search') search: string | undefined): Promise<GroupMemberListDto> {
    return this.groups.members(id, { ...query, search });
  }

  @Post(':id/members')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'addGroupMembers', summary: 'Add people. Safe to repeat. Site admins only' })
  @ApiNoContentResponse()
  @ApiErrors(400, 401, 403, 404)
  async add(@Param('id', IdParamPipe) id: number, @Body() body: AddMembersDto, @CurrentUser() user: AuthUser): Promise<void> {
    await this.groups.addMembers(id, body, user);
  }

  @Delete(':id/members/:userId')
  @RequireSiteRole('admin')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeGroupMember', summary: 'Remove a person, deactivated ones too. Site admins only' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  async removeMember(@Param('id', IdParamPipe) id: number, @Param('userId', IdParamPipe) userId: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.groups.removeMember(id, userId, user);
  }
}
