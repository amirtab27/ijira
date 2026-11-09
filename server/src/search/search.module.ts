import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({ imports: [SettingsModule], controllers: [SearchController], providers: [SearchService], exports: [SearchService] })
export class SearchModule {}
