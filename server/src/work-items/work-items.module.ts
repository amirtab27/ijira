import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { AttachmentsService } from './attachments.service';
import { AttachmentsController, CommentsController, LinksController, WatchersController } from './collaboration.controller';
import { CommentsService } from './comments.service';
import { ItemActionsService } from './item-actions.service';
import { ItemGate } from './item-gate.service';
import { ItemViewService } from './item-view.service';
import { LinksService } from './links.service';
import { PageLinksController } from './page-links.controller';
import { PageLinksService } from './page-links.service';
import { WorkLogsController } from './worklogs.controller';
import { WorkLogsService } from './worklogs.service';
import { WatchersService } from './watchers.service';
import { SpaceWorkItemsController, WorkItemsController } from './work-items.controller';
import { WorkItemsService } from './work-items.service';

@Module({
  imports: [SettingsModule],
  controllers: [SpaceWorkItemsController, WorkItemsController, CommentsController, AttachmentsController, LinksController, WatchersController, WorkLogsController, PageLinksController],
  providers: [WorkItemsService, ItemActionsService, ItemViewService, ItemGate, CommentsService, AttachmentsService, LinksService, WatchersService, WorkLogsService, PageLinksService],
  exports: [WorkItemsService, ItemActionsService, ItemViewService, ItemGate],
})
export class WorkItemsModule {}
