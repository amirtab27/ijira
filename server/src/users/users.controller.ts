import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequireSiteRole } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { sessionToken } from '../auth/session.service';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import {
  ChangePasswordDto,
  CreateUserDto,
  ListUsersQueryDto,
  PasswordFieldDto,
  UpdateProfileDto,
  UpdateUserDto,
  UserDto,
  UserListDto,
} from './users.dto';
import { UsersService } from './users.service';

@ApiTags('me')
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ operationId: 'getMe', summary: 'The signed-in user, including their site role' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(401)
  get(@CurrentUser() user: AuthUser): Promise<UserDto> {
    return this.users.get(user.id);
  }

  @Patch()
  @ApiOperation({ operationId: 'updateMe', summary: 'Edit your own profile (US-03)' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(400, 401, 409)
  update(@Body() body: UpdateProfileDto, @CurrentUser() user: AuthUser): Promise<UserDto> {
    return this.users.update(user.id, body, user.id);
  }

  @Post('password')
  @HttpCode(204)
  @ApiOperation({ operationId: 'changeMyPassword', summary: 'Change your own password (US-02). Ends your other sessions' })
  @ApiNoContentResponse({ description: 'Changed' })
  @ApiErrors(400, 401, 429)
  changePassword(@Body() body: ChangePasswordDto, @CurrentUser() user: AuthUser, @Req() req: Request): Promise<void> {
    return this.users.changeOwnPassword(user.id, body.currentPassword, body.newPassword, sessionToken(req));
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
  @ApiOperation({ operationId: 'createUser', summary: 'Create an account (A-01). Site admins only' })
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
  @ApiOperation({ operationId: 'updateUser', summary: 'Edit a profile, username or site role (US-05). Site admins only' })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateUserDto, @CurrentUser() actor: AuthUser): Promise<UserDto> {
    return this.users.update(id, body, actor.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteUser',
    summary: 'Delete a user (US-02). Site admins only',
    description: 'They can no longer sign in and leave the list. Their history remains, and their username and email stay taken.',
  })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiErrors(401, 403, 404, 409)
  delete(@Param('id', IdParamPipe) id: number, @CurrentUser() actor: AuthUser): Promise<void> {
    return this.users.delete(id, actor.id);
  }

  @Post(':id/password')
  @HttpCode(204)
  @ApiOperation({ operationId: 'resetUserPassword', summary: 'Reset a password (US-02, A-02). Ends all their sessions. Site admins only' })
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
