import { Controller, Delete, Get, HttpCode, Param, Put, Query } from '@nestjs/common';
import { ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { LimitQueryDto, RecentItemListDto, RecentSpaceListDto, STAR_KINDS, StarKind, StarListDto } from './personal.dto';
import { PersonalService } from './personal.service';

function starKind(kind: string): StarKind {
  if (!(STAR_KINDS as readonly string[]).includes(kind)) throw ApiError.badRequest('STAR_KIND_UNAVAILABLE', 'kind must be space, board or filter.');
  return kind as StarKind;
}

@ApiTags('me')
@Controller('me')
export class PersonalController {
  constructor(private readonly personal: PersonalService) {}

  @Get('stars')
  @ApiOperation({ operationId: 'listStars', summary: 'Starred spaces and boards (For you, Starred)' })
  @ApiOkResponse({ type: StarListDto })
  @ApiErrors(401)
  stars(@CurrentUser() user: AuthUser): Promise<StarListDto> {
    return this.personal.stars(user);
  }

  @Put('stars/:kind/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'addStar', summary: 'Star a space or board. Safe to repeat', description: 'kind is space, board or filter. 404 for a target the caller cannot see. 400 STAR_KIND_UNAVAILABLE for filter until Phase 2.' })
  @ApiNoContentResponse()
  @ApiErrors(400, 401, 404)
  async add(@Param('kind') kind: string, @Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.personal.star(starKind(kind), id, user, true);
  }

  @Delete('stars/:kind/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeStar', summary: 'Remove a star. Safe to repeat', description: 'kind is space, board or filter.' })
  @ApiNoContentResponse()
  @ApiErrors(400, 401, 404)
  async remove(@Param('kind') kind: string, @Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.personal.star(starKind(kind), id, user, false);
  }

  @Get('recent-items')
  @ApiOperation({ operationId: 'listRecentItems', summary: 'Work items the caller opened, most recent first (For you, Recent; global search)', description: 'Opening an item with GET /work-items/{key} records it.' })
  @ApiOkResponse({ type: RecentItemListDto })
  @ApiErrors(400, 401)
  recentItems(@Query() query: LimitQueryDto, @CurrentUser() user: AuthUser): Promise<RecentItemListDto> {
    return this.personal.recentItems(user, query.limit);
  }

  @Get('recent-spaces')
  @ApiOperation({ operationId: 'listRecentSpaces', summary: 'Spaces the caller opened, most recent first', description: 'Opening a space with GET /spaces/{key} records it.' })
  @ApiOkResponse({ type: RecentSpaceListDto })
  @ApiErrors(401)
  recentSpaces(@CurrentUser() user: AuthUser): Promise<RecentSpaceListDto> {
    return this.personal.recentSpaces(user);
  }
}
