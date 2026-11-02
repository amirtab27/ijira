import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { createValidationPipe } from './common/validation';
import { DatabaseModule } from './db/database.module';
import { HealthController } from './health/health.controller';
import { SettingsModule } from './settings/settings.module';
import { SpaceAccessModule } from './spaces/space-access.service';
import { SpacesModule } from './spaces/spaces.module';
import { UsersModule } from './users/users.module';
import { WorkflowsModule } from './workflows/workflows.module';

@Module({
  imports: [DatabaseModule, AuditModule, AuthModule, SpaceAccessModule, UsersModule, SettingsModule, WorkflowsModule, SpacesModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
