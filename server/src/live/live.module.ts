import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { LiveController } from './live.controller';
import { LiveEvents } from './live-events.service';
import { LiveInterceptor } from './live.interceptor';

@Global()
@Module({
  controllers: [LiveController],
  providers: [LiveEvents, { provide: APP_INTERCEPTOR, useClass: LiveInterceptor }],
  exports: [LiveEvents],
})
export class LiveModule {}
