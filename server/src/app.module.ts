import { Module } from '@nestjs/common';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { createValidationPipe } from './common/validation';
import { DatabaseModule } from './db/database.module';
import { BoardsModule } from './boards/boards.module';
import { BulkModule } from './bulk/bulk.module';
import { CustomFieldsModule } from './custom-fields/custom-fields.module';
import { FiltersModule } from './filters/filters.module';
import { GroupsModule } from './groups/groups.module';
import { IqlModule } from './iql/iql.module';
import { LiveModule } from './live/live.module';
import { DashboardsModule } from './dashboards/dashboards.module';
import { MailModule } from './mail/mail.module';
import { ReportsModule } from './reports/reports.module';
import { SprintsModule } from './sprints/sprints.module';
import { SearchModule } from './search/search.module';
import { HealthController } from './health/health.controller';
import { NotificationsModule } from './notifications/notifications.module';
import { PersonalModule } from './personal/personal.module';
import { SettingsModule } from './settings/settings.module';
import { SpaceAccessModule } from './spaces/space-access.service';
import { SpacesModule } from './spaces/spaces.module';
import { StorageModule } from './storage/storage.module';
import { UsersModule } from './users/users.module';
import { WorkItemsModule } from './work-items/work-items.module';
import { WorkflowsModule } from './workflows/workflows.module';

@Module({
  imports: [DatabaseModule, AuditModule, IqlModule, LiveModule, StorageModule, NotificationsModule, PersonalModule, AuthModule, SpaceAccessModule, UsersModule, SettingsModule, WorkflowsModule, SpacesModule, WorkItemsModule, BoardsModule, SprintsModule, SearchModule, GroupsModule, FiltersModule, BulkModule, CustomFieldsModule, ReportsModule, DashboardsModule, MailModule],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class AppModule {}
