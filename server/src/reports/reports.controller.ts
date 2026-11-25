import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { FlowReportsService } from './flow-reports.service';
import {
  AverageAgeDto, CompletedSprintListDto, CompletedSprintsQueryDto, ControlChartDto, CreatedVsResolvedDto, CumulativeFlowDto, EpicBurndownQueryDto, FlowItemsDto, FlowItemsQueryDto, PeriodQueryDto, PieChartDto, PieQueryDto, ReleaseQueryDto, ReportSummaryDto,
  ScopeSeriesDto, SprintReportDto, SprintReportQueryDto, SprintSeriesDto, TimeTrackingDto, VelocityDto, VelocityQueryDto, VersionReportDto, WorkloadDto, WorkloadQueryDto,
} from './reports.dto';
import { ScrumReportsService } from './scrum-reports.service';

const NOTE = 'Visible to anyone who can browse the space; only items the viewer may see are counted (P-71). "Done" is a final status (P-70). Figures follow the board\'s estimation statistic (SC-20). Every figure carries item keys for drill-through (RP-05).';

@ApiTags('reports')
@Controller('boards/:id/reports')
export class ReportsController {
  constructor(
    private readonly scrum: ScrumReportsService,
    private readonly flow: FlowReportsService,
  ) {}

  @Get()
  @ApiOperation({ operationId: 'getReportSummary', summary: 'The Reports tab summary: which reports the board offers, and headline counts (RP-01)', description: NOTE })
  @ApiOkResponse({ type: ReportSummaryDto })
  @ApiErrors(401, 403, 404)
  summary(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<ReportSummaryDto> {
    return this.flow.summary(id, user);
  }

  // ---------- RP-02, Scrum boards only ----------

  @Get('completed-sprints')
  @ApiOperation({ operationId: 'getCompletedSprints', summary: 'Closed sprints with committed, completed and not completed counts, newest first (SC-17)', description: `Scrum boards only (409 NOT_A_SCRUM_BOARD). ${NOTE}` })
  @ApiOkResponse({ type: CompletedSprintListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  completedSprints(@Param('id', IdParamPipe) id: number, @Query() query: CompletedSprintsQueryDto, @CurrentUser() user: AuthUser): Promise<CompletedSprintListDto> {
    return this.scrum.completedSprints(id, query.limit ?? 20, user);
  }

  @Get('burndown')
  @ApiOperation({
    operationId: 'getBurndown',
    summary: 'Sprint burndown: remaining estimate at the end of each day, with scope changes and an ideal line over the board\'s working days (SC-21)',
    description: `Scrum boards only. 409 SPRINT_NOT_STARTED for a future sprint. Scope added after the sprint started shows as addedEstimate and in scope. ${NOTE}`,
  })
  @ApiOkResponse({ type: SprintSeriesDto })
  @ApiErrors(400, 401, 403, 404, 409)
  burndown(@Param('id', IdParamPipe) id: number, @Query() query: SprintReportQueryDto, @CurrentUser() user: AuthUser): Promise<SprintSeriesDto> {
    return this.scrum.burndown(id, query.sprintId, user);
  }

  @Get('burnup')
  @ApiOperation({ operationId: 'getBurnup', summary: 'Sprint burnup: scope and completed work at the end of each day', description: `Same points as the burndown, without the ideal line. ${NOTE}` })
  @ApiOkResponse({ type: SprintSeriesDto })
  @ApiErrors(400, 401, 403, 404, 409)
  burnup(@Param('id', IdParamPipe) id: number, @Query() query: SprintReportQueryDto, @CurrentUser() user: AuthUser): Promise<SprintSeriesDto> {
    return this.scrum.burnup(id, query.sprintId, user);
  }

  @Get('sprint-report')
  @ApiOperation({ operationId: 'getSprintReport', summary: 'Sprint report: committed, added, completed, not completed and removed work, with the items', description: `Works for active and closed sprints, including the WF-08/11 check of the last column. ${NOTE}` })
  @ApiOkResponse({ type: SprintReportDto })
  @ApiErrors(400, 401, 403, 404, 409)
  sprintReport(@Param('id', IdParamPipe) id: number, @Query() query: SprintReportQueryDto, @CurrentUser() user: AuthUser): Promise<SprintReportDto> {
    return this.scrum.sprintReport(id, query.sprintId, user);
  }

  @Get('velocity')
  @ApiOperation({ operationId: 'getVelocity', summary: 'Velocity: committed and completed estimate of the last closed sprints, oldest first', description: NOTE })
  @ApiOkResponse({ type: VelocityDto })
  @ApiErrors(400, 401, 403, 404, 409)
  velocity(@Param('id', IdParamPipe) id: number, @Query() query: VelocityQueryDto, @CurrentUser() user: AuthUser): Promise<VelocityDto> {
    return this.scrum.velocity(id, query.limit ?? 7, user);
  }

  @Get('epic-burndown')
  @ApiOperation({ operationId: 'getEpicBurndown', summary: 'Epic burndown: scope and completed work of an epic\'s children and their sub-tasks, day by day', description: `Children are replayed from parent history, so work moved in or out of the epic shows when it happened. ${NOTE}` })
  @ApiOkResponse({ type: ScopeSeriesDto })
  @ApiErrors(400, 401, 403, 404, 409)
  epicBurndown(@Param('id', IdParamPipe) id: number, @Query() query: EpicBurndownQueryDto, @CurrentUser() user: AuthUser): Promise<ScopeSeriesDto> {
    return this.scrum.epicBurndown(id, query.epicKey, query.from, user);
  }

  @Get('release-burndown')
  @ApiOperation({ operationId: 'getReleaseBurndown', summary: 'Release burndown: scope and completed work of the items with a fix version, day by day', description: `Membership is replayed from fix version history. ${NOTE}` })
  @ApiOkResponse({ type: ScopeSeriesDto })
  @ApiErrors(400, 401, 403, 404, 409)
  releaseBurndown(@Param('id', IdParamPipe) id: number, @Query() query: ReleaseQueryDto, @CurrentUser() user: AuthUser): Promise<ScopeSeriesDto> {
    return this.scrum.releaseBurndown(id, query.versionId, query.from, user);
  }

  @Get('version-report')
  @ApiOperation({ operationId: 'getVersionReport', summary: 'Version report: what is done, in progress and to do in a version, with the items', description: NOTE })
  @ApiOkResponse({ type: VersionReportDto })
  @ApiErrors(400, 401, 403, 404, 409)
  versionReport(@Param('id', IdParamPipe) id: number, @Query() query: ReleaseQueryDto, @CurrentUser() user: AuthUser): Promise<VersionReportDto> {
    return this.scrum.versionReport(id, query.versionId, user);
  }

  // ---------- RP-03, every board ----------

  @Get('cumulative-flow')
  @ApiOperation({ operationId: 'getCumulativeFlow', summary: 'Cumulative flow: items per board column at the end of each day', description: NOTE })
  @ApiOkResponse({ type: CumulativeFlowDto })
  @ApiErrors(400, 401, 403, 404)
  cumulativeFlow(@Param('id', IdParamPipe) id: number, @Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser): Promise<CumulativeFlowDto> {
    return this.flow.cumulativeFlow(id, query, user);
  }

  @Get('cumulative-flow/items')
  @ApiOperation({ operationId: 'getCumulativeFlowItems', summary: 'The work items in one band of the cumulative flow: a day and a column (RP-05)', description: `The count equals that band's count in the cumulative flow. ${NOTE}` })
  @ApiOkResponse({ type: FlowItemsDto })
  @ApiErrors(400, 401, 403, 404)
  cumulativeFlowItems(@Param('id', IdParamPipe) id: number, @Query() query: FlowItemsQueryDto, @CurrentUser() user: AuthUser): Promise<FlowItemsDto> {
    return this.flow.flowItems(id, query.date, query.columnId, user);
  }

  @Get('control-chart')
  @ApiOperation({ operationId: 'getControlChart', summary: 'Control chart: lead and cycle time of items resolved in the period, with mean, median and deviation', description: NOTE })
  @ApiOkResponse({ type: ControlChartDto })
  @ApiErrors(400, 401, 403, 404)
  controlChart(@Param('id', IdParamPipe) id: number, @Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser): Promise<ControlChartDto> {
    return this.flow.controlChart(id, query, user);
  }

  @Get('created-vs-resolved')
  @ApiOperation({ operationId: 'getCreatedVsResolved', summary: 'Created vs resolved: items created and resolved per day, week or month', description: NOTE })
  @ApiOkResponse({ type: CreatedVsResolvedDto })
  @ApiErrors(400, 401, 403, 404)
  createdVsResolved(@Param('id', IdParamPipe) id: number, @Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser): Promise<CreatedVsResolvedDto> {
    return this.flow.createdVsResolved(id, query, user);
  }

  @Get('average-age')
  @ApiOperation({ operationId: 'getAverageAge', summary: 'Average age of the items that were open at the end of each day, week or month', description: NOTE })
  @ApiOkResponse({ type: AverageAgeDto })
  @ApiErrors(400, 401, 403, 404)
  averageAge(@Param('id', IdParamPipe) id: number, @Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser): Promise<AverageAgeDto> {
    return this.flow.averageAge(id, query, user);
  }

  @Get('time-tracking')
  @ApiOperation({ operationId: 'getTimeTrackingReport', summary: 'Time tracking: original, remaining and logged time of the items that had work logged in the period', description: NOTE })
  @ApiOkResponse({ type: TimeTrackingDto })
  @ApiErrors(400, 401, 403, 404)
  timeTracking(@Param('id', IdParamPipe) id: number, @Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser): Promise<TimeTrackingDto> {
    return this.flow.timeTracking(id, query, user);
  }

  @Get('workload')
  @ApiOperation({ operationId: 'getUserWorkload', summary: 'User workload: open work per assignee, with remaining time and story points', description: NOTE })
  @ApiOkResponse({ type: WorkloadDto })
  @ApiErrors(400, 401, 403, 404, 409)
  workload(@Param('id', IdParamPipe) id: number, @Query() query: WorkloadQueryDto, @CurrentUser() user: AuthUser): Promise<WorkloadDto> {
    return this.flow.workload(id, user, query.sprintId);
  }

  @Get('pie-chart')
  @ApiOperation({ operationId: 'getPieChart', summary: 'Pie chart: the board\'s items grouped by status, assignee, priority, type, component, version, label, resolution, epic or a custom field', description: NOTE })
  @ApiOkResponse({ type: PieChartDto })
  @ApiErrors(400, 401, 403, 404)
  pie(@Param('id', IdParamPipe) id: number, @Query() query: PieQueryDto, @CurrentUser() user: AuthUser): Promise<PieChartDto> {
    return this.flow.pie(id, query, user);
  }
}
