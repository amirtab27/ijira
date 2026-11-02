import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ApiErrors } from '../common/error-response.dto';
import { UserDto } from '../users/users.dto';
import { UsersService } from '../users/users.service';
import { Public } from './auth.decorators';
import { SignInDto } from './auth.dto';
import { AuthService } from './auth.service';
import { sessionToken, SessionService } from './session.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly users: UsersService,
  ) {}

  @Post('sign-in')
  @Public()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'signIn',
    summary: 'Sign in with username or email, and password',
    description: 'Sets the session cookie, and replaces any session the request already carried. A session ends after 8 hours with no request.',
  })
  @ApiOkResponse({ type: UserDto, description: 'The signed-in user' })
  @ApiErrors(400, 401, 429)
  async signIn(@Body() body: SignInDto, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<UserDto> {
    const { userId, token } = await this.auth.signIn(body.identifier, body.password, req.ip ?? 'unknown', sessionToken(req));
    this.sessions.setCookie(res, token);
    return this.users.get(userId);
  }

  @Post('sign-out')
  @Public()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'signOut',
    summary: 'End the current session',
    description: 'Open to signed-out callers and safe to repeat, so a browser holding an expired cookie can still clear it.',
  })
  @ApiNoContentResponse({ description: 'Signed out' })
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.signOut(sessionToken(req));
    this.sessions.clearCookie(res);
  }
}
