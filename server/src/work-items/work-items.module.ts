import { Module } from '@nestjs/common';
import { AttachmentsService } from './attachments.service';
import { AttachmentsController, CommentsController, LinksController, WatchersController } from './collaboration.controller';
import { CommentsService } from './comments.service';
import { ItemActionsService } from './item-actions.service';
import { ItemGate } from './item-gate.service';
import { ItemViewService } from './item-view.service';
import { LinksService } from './links.service';
import { WatchersService } from './watchers.service';
import { SpaceWorkItemsController, WorkItemsController } from './work-items.controller';
import { WorkItemsService } from './work-items.service';

@Module({
  controllers: [SpaceWorkItemsController, WorkItemsController, CommentsController, AttachmentsController, LinksController, WatchersController],
  providers: [WorkItemsService, ItemActionsService, ItemViewService, ItemGate, CommentsService, AttachmentsService, LinksService, WatchersService],
  exports: [WorkItemsService, ItemViewService, ItemGate],
})
export class WorkItemsModule {}
