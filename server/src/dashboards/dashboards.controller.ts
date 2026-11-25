import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import {
  AddGadgetDto, CopyDashboardDto, CreateDashboardDto, DashboardDto, DashboardListDto, DashboardListQueryDto, DefaultDashboardDto, GadgetCatalogueDto, GadgetDataDto, GadgetDto, SaveLayoutDto, SetDefaultDto, SetSharingDto,
  UpdateDashboardDto, UpdateGadgetDto,
} from './dashboards.dto';
import { DashboardsService } from './dashboards.service';

const RULES = 'Dashboards are personal. Sharing with one space or group is view-only (P-73). Site admins see no one else\'s dashboards. A dashboard you cannot see is 404; one you can see but not change is 403 DASHBOARD_VIEW_ONLY.';

@ApiTags('dashboards')
@Controller()
export class DashboardsController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('gadgets')
  @ApiOperation({ operationId: 'getGadgetCatalogue', summary: 'The gadgets that exist, with their settings (P-72)', description: 'Any signed-in person. The picker shows exactly this list.' })
  @ApiOkResponse({ type: GadgetCatalogueDto })
  @ApiErrors(401)
  catalogue(): GadgetCatalogueDto {
    return this.dashboards.catalogue();
  }

  @Get('dashboards')
  @ApiOperation({ operationId: 'listDashboards', summary: 'Your dashboards, or the ones shared with you (RP-04)', description: RULES })
  @ApiOkResponse({ type: DashboardListDto })
  @ApiErrors(400, 401)
  list(@Query() query: DashboardListQueryDto, @CurrentUser() user: AuthUser): Promise<DashboardListDto> {
    return this.dashboards.list(query, user);
  }

  @Get('me/default-dashboard')
  @ApiOperation({ operationId: 'getDefaultDashboard', summary: 'Your default dashboard with its gadgets, for For you (P-73)', description: '200 with dashboard null when you have not marked one.' })
  @ApiOkResponse({ type: DefaultDashboardDto })
  @ApiErrors(401)
  defaultOf(@CurrentUser() user: AuthUser): Promise<DefaultDashboardDto> {
    return this.dashboards.defaultOf(user);
  }

  @Post('dashboards')
  @ApiOperation({ operationId: 'createDashboard', summary: 'Create a dashboard. It is never made the default automatically', description: '409 NAME_TAKEN when you already have one with this name (ignoring case).' })
  @ApiCreatedResponse({ type: DashboardDto })
  @ApiErrors(400, 401, 409)
  create(@Body() body: CreateDashboardDto, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.create(body, user);
  }

  @Get('dashboards/:id')
  @ApiOperation({ operationId: 'getDashboard', summary: 'A dashboard with its gadgets and layout; opening it counts as viewing it', description: RULES })
  @ApiOkResponse({ type: DashboardDto })
  @ApiErrors(401, 404)
  get(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.get(id, user);
  }

  @Patch('dashboards/:id')
  @ApiOperation({ operationId: 'updateDashboard', summary: 'Rename, describe or change the layout of your own dashboard', description: 'A layout with fewer columns folds the gadgets of the removed columns into the last, in order. 409 DASHBOARD_CHANGED when expectedUpdatedAt is stale. ' + RULES })
  @ApiOkResponse({ type: DashboardDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateDashboardDto, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.update(id, body, user);
  }

  @Delete('dashboards/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteDashboard', summary: 'Delete your own dashboard; everyone it was shared with loses it. Deleting the default clears the default', description: RULES })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    return this.dashboards.remove(id, user);
  }

  @Put('dashboards/:id/sharing')
  @ApiOperation({ operationId: 'setDashboardSharing', summary: 'Share your dashboard, view-only, with one space you belong to or one group; or make it private again', description: 'Going private removes access at once: viewers get 404 on their next request. ' + RULES })
  @ApiOkResponse({ type: DashboardDto })
  @ApiErrors(400, 401, 403, 404)
  setSharing(@Param('id', IdParamPipe) id: number, @Body() body: SetSharingDto, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.setSharing(id, body, user);
  }

  @Put('dashboards/:id/default')
  @ApiOperation({ operationId: 'setDashboardDefault', summary: 'Mark your own dashboard as your default (one at a time) or clear it', description: RULES })
  @ApiOkResponse({ type: DashboardDto })
  @ApiErrors(400, 401, 403, 404)
  setDefault(@Param('id', IdParamPipe) id: number, @Body() body: SetDefaultDto, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.setDefault(id, body.isDefault, user);
  }

  @Post('dashboards/:id/copy')
  @ApiOperation({ operationId: 'copyDashboard', summary: 'Copy a dashboard you can see into your own: private, not the default, same gadgets', description: RULES })
  @ApiCreatedResponse({ type: DashboardDto })
  @ApiErrors(400, 401, 404, 409)
  copy(@Param('id', IdParamPipe) id: number, @Body() body: CopyDashboardDto, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.copy(id, body, user);
  }

  @Post('dashboards/:id/gadgets')
  @ApiOperation({ operationId: 'addGadget', summary: 'Add a gadget at the top of the column with the fewest gadgets', description: 'Settings may be empty or partial: the gadget then has configured false and its data says needs_setup. 409 TOO_MANY_GADGETS beyond 20. ' + RULES })
  @ApiCreatedResponse({ type: GadgetDto })
  @ApiErrors(400, 401, 403, 404, 409)
  addGadget(@Param('id', IdParamPipe) id: number, @Body() body: AddGadgetDto, @CurrentUser() user: AuthUser): Promise<GadgetDto> {
    return this.dashboards.addGadget(id, body, user);
  }

  @Patch('dashboards/:id/gadgets/:gadgetId')
  @ApiOperation({ operationId: 'updateGadget', summary: 'Configure a gadget: its title and its settings, required ones included', description: RULES })
  @ApiOkResponse({ type: GadgetDto })
  @ApiErrors(400, 401, 403, 404)
  updateGadget(@Param('id', IdParamPipe) id: number, @Param('gadgetId', IdParamPipe) gadgetId: number, @Body() body: UpdateGadgetDto, @CurrentUser() user: AuthUser): Promise<GadgetDto> {
    return this.dashboards.updateGadget(id, gadgetId, body, user);
  }

  @Delete('dashboards/:id/gadgets/:gadgetId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeGadget', summary: 'Remove a gadget from your dashboard', description: RULES })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404)
  removeGadget(@Param('id', IdParamPipe) id: number, @Param('gadgetId', IdParamPipe) gadgetId: number, @CurrentUser() user: AuthUser): Promise<void> {
    return this.dashboards.removeGadget(id, gadgetId, user);
  }

  @Put('dashboards/:id/layout')
  @ApiOperation({ operationId: 'saveDashboardLayout', summary: 'Save the layout and every gadget\'s column and position together (edit mode)', description: 'columns lists gadget ids per column and must name every gadget once. 409 DASHBOARD_CHANGED when expectedUpdatedAt is stale. ' + RULES })
  @ApiOkResponse({ type: DashboardDto })
  @ApiErrors(400, 401, 403, 404, 409)
  saveLayout(@Param('id', IdParamPipe) id: number, @Body() body: SaveLayoutDto, @CurrentUser() user: AuthUser): Promise<DashboardDto> {
    return this.dashboards.saveLayout(id, body, user);
  }

  @Get('dashboards/:id/gadgets/:gadgetId/data')
  @ApiOperation({
    operationId: 'getGadgetData',
    summary: 'The data of one gadget, for the viewer: their permissions and, for Assigned to me, their own items',
    description: 'status is ok, needs_setup (a required setting is missing) or unavailable (the filter, board or sprint was deleted or the viewer cannot see it; the same answer either way, P-14). One gadget failing never affects another. ' + RULES,
  })
  @ApiOkResponse({ type: GadgetDataDto })
  @ApiErrors(401, 404)
  gadgetData(@Param('id', IdParamPipe) id: number, @Param('gadgetId', IdParamPipe) gadgetId: number, @CurrentUser() user: AuthUser): Promise<GadgetDataDto> {
    return this.dashboards.gadgetData(id, gadgetId, user);
  }
}
