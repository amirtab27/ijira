import { Module } from '@nestjs/common';
import { WorkItemsModule } from '../work-items/work-items.module';
import { BoardsController } from './boards.controller';
import { BoardsService } from './boards.service';

@Module({ imports: [WorkItemsModule], controllers: [BoardsController], providers: [BoardsService], exports: [BoardsService] })
export class BoardsModule {}
