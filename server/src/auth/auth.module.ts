import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthGuard } from './auth.guard';
import { NoSessionResolver, SessionResolver } from './session-resolver';

@Module({
  providers: [
    { provide: SessionResolver, useClass: NoSessionResolver },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AuthModule {}
