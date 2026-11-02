import { Module } from '@nestjs/common';
import { WorkflowsModule } from '../workflows/workflows.module';
import { SpaceConfigService } from './space-config.service';
import { RoleNamesController, SpaceConfigController, SpacesController } from './spaces.controller';
import { SpacesService } from './spaces.service';

@Module({
  imports: [WorkflowsModule],
  controllers: [SpacesController, SpaceConfigController, RoleNamesController],
  providers: [SpacesService, SpaceConfigService],
  exports: [SpacesService],
})
export class SpacesModule {}
