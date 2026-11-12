import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AllowDuringPasswordChange, CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { sessionToken } from '../auth/session.service';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { SpaceAccess } from '../spaces/space-access.service';
import {
  ChangePasswordDto,
  CreateUserDto,
  ListUsersQueryDto,
  PasswordFieldDto,
  PreferenceDto,
  PreferenceListDto,
  PutPreferenceDto,
  UpdateProfileDto,
  UpdateUserDto,
  UserDto,
  UserListDto,
  UserLookupQueryDto,
  UserSummaryListDto,
} from './users.dto';
import { UsersService } from './users.service';

@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @AllowDuringPasswordChange()
  @ApiOperation({ operationId: 'getMe', summary: 'The signed-in user, including site role and passwordChangeRequired' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(401)
  get(@CurrentUser() user: AuthUser): Promise<UserDto> {
    return this.users.get(user.id);
  }

  @Patch()
  @ApiOperation({ operationId: 'updateMe', summary: 'Edit your own display name, avatar and time zone (US-03, P-31)' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(400, 401, 403)
  update(@Body() body: UpdateProfileDto, @CurrentUser() user: AuthUser): Promise<UserDto> {
    return this.users.update(user.id, body, user.id);
  }

  @Post('password')
  @AllowDuringPasswordChange()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'changeMyPassword',
    summary: 'Change your own password (US-02). Ends your other sessions',
    description: 'currentPassword is required unless passwordChangeRequired is set (P-30). 400 SAME_PASSWORD if the new one matches the current one.',
  })
  @ApiNoContentResponse({ description: 'Changed; passwordChangeRequired is now null' })
  @ApiErrors(400, 401, 429)
  changePassword(@Body() body: ChangePasswordDto, @CurrentUser() user: AuthUser, @Req() req: Request): Promise<void> {
    return this.users.changeOwnPassword(user.id, body.currentPassword, body.newPassword, sessionToken(req));
  }

  @Get('preferences')
  @ApiOperation({ operationId: 'listMyPreferences', summary: 'All your saved preferences: sidebar, tab order, last board (NV-02, SP-05)' })
  @ApiOkResponse({ type: PreferenceListDto })
  @ApiErrors(401, 403)
  async preferences(@CurrentUser() user: AuthUser): Promise<PreferenceListDto> {
    return { items: await this.users.preferences(user.id) };
  }

  @Get('preferences/:key')
  @ApiOperation({ operationId: 'getMyPreference', summary: 'One saved preference; 200 with value null and updatedAt null when it has never been set', description: 'Unset is not an error, so a page load that asks for a default does not log a 404.' })
  @ApiOkResponse({ type: PreferenceDto })
  @ApiErrors(401, 403)
  preference(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<PreferenceDto> {
    return this.users.preference(user.id, key);
  }

  @Put('preferences/:key')
  @ApiOperation({
    operationId: 'putMyPreference',
    summary: 'Save a preference, replacing any earlier value',
    description: 'Keys are a lowercase name with an optional suffix, such as sidebar, tabs:PTB or board:PTB. Values are JSON objects up to 16 KB.',
  })
  @ApiOkResponse({ type: PreferenceDto })
  @ApiErrors(400, 401, 403)
  putPreference(@Param('key') key: string, @Body() body: PutPreferenceDto, @CurrentUser() user: AuthUser): Promise<PreferenceDto> {
    return this.users.putPreference(user.id, key, body.value);
  }

  @Delete('preferences/:key')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteMyPreference', summary: 'Go back to the default. Safe to repeat' })
  @ApiNoContentResponse({ description: 'Removed' })
  @ApiErrors(401, 403)
  deletePreference(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<void> {
    return this.users.deletePreference(user.id, key);
  }
}

@ApiTags('users')
@Controller('user-lookup')
export class UserLookupController {
  constructor(
    private readonly users: UsersService,
    private readonly access: SpaceAccess,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'lookupUsers',
    summary: 'Find active people for pickers. Any signed-in user',
    description: 'No emails. With spaceKey, members of that space only, as for an assignee picker.',
  })
  @ApiOkResponse({ type: UserSummaryListDto })
  @ApiErrors(400, 401, 403, 404)
  async lookup(@Query() query: UserLookupQueryDto, @CurrentUser() user: AuthUser): Promise<UserSummaryListDto> {
    const spaceId = query.spaceKey ? (await this.access.browse(query.spaceKey, user)).space.id : null;
    return this.users.lookup(query, spaceId);
  }
}

@ApiTags('users')
@RequireSiteRole('admin')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ operationId: 'listUsers', summary: 'Admin user list, with last sign-in (US-04). Site admins only' })
  @ApiOkResponse({ type: UserListDto })
  @ApiErrors(400, 401, 403)
  list(@Query() query: ListUsersQueryDto): Promise<UserListDto> {
    return this.users.list(query);
  }

  @Post()
  @ApiOperation({ operationId: 'createUser', summary: 'Create an account (A-01). They must change the password at first sign-in (P-30). Site admins only' })
  @ApiCreatedResponse({ type: UserDto })
  @ApiErrors(400, 401, 403, 409)
  create(@Body() body: CreateUserDto, @CurrentUser() actor: AuthUser): Promise<UserDto> {
    return this.users.create(body, actor.id);
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getUser', summary: 'One user. Site admins only' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(401, 403, 404)
  get(@Param('id', IdParamPipe) id: number): Promise<UserDto> {
    return this.users.get(id);
  }

  @Patch(':id')
  @ApiOperation({ operationId: 'updateUser', summary: 'Edit a profile, including email, employee ID, capacity, username and site role (P-31, US-05). Site admins only' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateUserDto, @CurrentUser() actor: AuthUser): Promise<UserDto> {
    return this.users.update(id, body, actor.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteUser',
    summary: 'Delete a user, anonymising them (US-02, P-29, P-38). Site admins only',
    description: 'Shown as "Former user" everywhere; username, email, employee ID, avatar and credentials are cleared, so the username and email can be reused. No restore.',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(401, 403, 404, 409)
  delete(@Param('id', IdParamPipe) id: number, @CurrentUser() actor: AuthUser): Promise<void> {
    return this.users.delete(id, actor.id);
  }

  @Post(':id/password')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'resetUserPassword',
    summary: 'Reset a password (US-02, A-02). Ends their sessions; they must change it at next sign-in (P-30). Site admins only',
  })
  @ApiNoContentResponse({ description: 'Reset' })
  @ApiErrors(400, 401, 403, 404)
  resetPassword(@Param('id', IdParamPipe) id: number, @Body() body: PasswordFieldDto, @CurrentUser() actor: AuthUser): Promise<void> {
    return this.users.resetPassword(id, body.newPassword, actor.id);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'deactivateUser',
    summary: 'Deactivate a user (US-02). Ends all their sessions. Site admins only',
    description: 'They keep their history but cannot sign in. Safe to repeat.',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(401, 403, 404, 409)
  deactivate(@Param('id', IdParamPipe) id: number, @CurrentUser() actor: AuthUser): Promise<UserDto> {
    return this.users.deactivate(id, actor.id);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  @ApiOperation({ operationId: 'reactivateUser', summary: 'Let a deactivated user sign in again. Safe to repeat. Site admins only' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(401, 403, 404)
  reactivate(@Param('id', IdParamPipe) id: number, @CurrentUser() actor: AuthUser): Promise<UserDto> {
    return this.users.reactivate(id, actor.id);
  }
}
