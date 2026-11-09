import { Module } from '@nestjs/common';
import { StatusesService } from './statuses.service';
import { TransitionsService } from './transitions.service';
import { ResolutionsController, StatusesController, TransitionsController, WorkflowsController, WorkTypeWorkflowController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';

@Module({
  controllers: [StatusesController, ResolutionsController, WorkflowsController, WorkTypeWorkflowController, TransitionsController],
  providers: [StatusesService, WorkflowsService, TransitionsService],
  exports: [WorkflowsService, TransitionsService],
})
export class WorkflowsModule {}
