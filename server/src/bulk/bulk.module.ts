import { Module } from '@nestjs/common';
import { SearchModule } from '../search/search.module';
import { SprintsModule } from '../sprints/sprints.module';
import { WorkItemsModule } from '../work-items/work-items.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { BulkController } from './bulk.controller';
import { BulkService } from './bulk.service';

@Module({ imports: [WorkItemsModule, WorkflowsModule, SprintsModule, SearchModule], controllers: [BulkController], providers: [BulkService] })
export class BulkModule {}
