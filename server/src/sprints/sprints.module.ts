import { Module } from '@nestjs/common';
import { BoardsModule } from '../boards/boards.module';
import { SettingsModule } from '../settings/settings.module';
import { PlanningService } from './planning.service';
import { SprintsController } from './sprints.controller';
import { SprintsService } from './sprints.service';

@Module({ imports: [BoardsModule, SettingsModule], controllers: [SprintsController], providers: [SprintsService, PlanningService], exports: [SprintsService] })
export class SprintsModule {}
