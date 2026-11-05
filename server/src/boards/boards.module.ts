import { Module } from '@nestjs/common';
import { WorkItemsModule } from '../work-items/work-items.module';
import { BoardsController } from './boards.controller';
import { BoardConfigService } from './board-config.service';
import { BoardDisplayService } from './board-display.service';
import { SpaceWorkflowService } from './space-workflow.service';
import { BoardsService } from './boards.service';

@Module({ imports: [WorkItemsModule], controllers: [BoardsController], providers: [BoardsService, SpaceWorkflowService, BoardConfigService, BoardDisplayService], exports: [BoardsService, BoardDisplayService] })
export class BoardsModule {}
