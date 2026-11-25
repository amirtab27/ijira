import { Module } from '@nestjs/common';
import { ReportsModule } from '../reports/reports.module';
import { SearchModule } from '../search/search.module';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';

@Module({ imports: [ReportsModule, SearchModule], controllers: [DashboardsController], providers: [DashboardsService], exports: [DashboardsService] })
export class DashboardsModule {}
