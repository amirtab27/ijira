import { forwardRef, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersModule } from '../users/users.module';
import { AttemptLimiter } from './attempt-limiter';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { SessionResolver } from './session-resolver';
import { SessionService } from './session.service';

@Module({
  imports: [forwardRef(() => UsersModule)],
  controllers: [AuthController],
  providers: [
    AttemptLimiter,
    AuthService,
    SessionService,
    { provide: SessionResolver, useExisting: SessionService },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AttemptLimiter, SessionService],
})
export class AuthModule {}
