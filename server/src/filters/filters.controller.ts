import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { CreateFilterDto, FilterListQueryDto, SavedFilterDto, SavedFilterListDto, UpdateFilterDto } from './filters.dto';
import { FiltersService } from './filters.service';

@ApiTags('filters')
@Controller('filters')
export class FiltersController {
  constructor(private readonly filters: FiltersService) {}

  @Get()
  @ApiOperation({ operationId: 'listFilters', summary: 'The Filters page: starred, my filters, shared with me, and all (site admins) (SE-04)' })
  @ApiOkResponse({ type: SavedFilterListDto })
  @ApiErrors(400, 401, 403)
  list(@Query() query: FilterListQueryDto, @CurrentUser() user: AuthUser): Promise<SavedFilterListDto> {
    return this.filters.list(query, user);
  }

  @Post()
  @ApiOperation({ operationId: 'createFilter', summary: 'Save a filter (SE-04)', description: 'The query must be valid: 400 INVALID_FILTER with the position. 409 NAME_TAKEN among the owner\'s filters, ignoring case.' })
  @ApiCreatedResponse({ type: SavedFilterDto })
  @ApiErrors(400, 401, 403, 409)
  create(@Body() body: CreateFilterDto, @CurrentUser() user: AuthUser): Promise<SavedFilterDto> {
    return this.filters.create(body, user);
  }

  @Get(':id')
  @ApiOperation({ operationId: 'getFilter', summary: 'A filter the caller can see. A filter that is not shared with the caller is 404' })
  @ApiOkResponse({ type: SavedFilterDto })
  @ApiErrors(401, 404)
  get(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<SavedFilterDto> {
    return this.filters.get(id, user);
  }

  @Patch(':id')
  @ApiOperation({ operationId: 'updateFilter', summary: 'Rename, change the query or the sharing. The owner or a site admin', description: 'boardCount says how many boards will change when the query does.' })
  @ApiOkResponse({ type: SavedFilterDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateFilterDto, @CurrentUser() user: AuthUser): Promise<SavedFilterDto> {
    return this.filters.update(id, body, user);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteFilter', summary: 'Delete a filter. Blocked while boards use it (P-58)', description: '409 FILTER_IN_USE with details.boards [{id, name, spaceKey}].' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.filters.remove(id, user);
  }
}
