import { Module } from '@nestjs/common';
import { BoardsModule } from '../boards/boards.module';
import { FlowReportsService } from './flow-reports.service';
import { ReportDataService } from './report-data.service';
import { ReportsController } from './reports.controller';
import { ScrumReportsService } from './scrum-reports.service';

@Module({ imports: [BoardsModule], controllers: [ReportsController], providers: [ReportDataService, ScrumReportsService, FlowReportsService], exports: [ReportDataService, ScrumReportsService, FlowReportsService] })
export class ReportsModule {}
