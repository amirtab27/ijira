import { Module } from '@nestjs/common';
import { PersonalModule } from '../personal/personal.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { SpaceConfigService } from './space-config.service';
import { RoleNamesController, SpaceConfigController, SpacesController } from './spaces.controller';
import { SpacesService } from './spaces.service';

@Module({
  imports: [WorkflowsModule, PersonalModule],
  controllers: [SpacesController, SpaceConfigController, RoleNamesController],
  providers: [SpacesService, SpaceConfigService],
  exports: [SpacesService],
})
export class SpacesModule {}
