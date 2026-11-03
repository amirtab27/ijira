import { Global, Module } from '@nestjs/common';
import { FiltersController } from './filters.controller';
import { FiltersService } from './filters.service';

@Global()
@Module({ controllers: [FiltersController], providers: [FiltersService], exports: [FiltersService] })
export class FiltersModule {}
