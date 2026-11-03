import { Global, Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { IqlController } from './iql.controller';
import { IqlService } from './iql.service';

@Global()
@Module({ imports: [SettingsModule], controllers: [IqlController], providers: [IqlService], exports: [IqlService] })
export class IqlModule {}
