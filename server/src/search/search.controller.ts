import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { ActivityListDto, ActivityQueryDto, ForYouListDto, ForYouQueryDto, QuerySearchDto, QuerySearchResultDto, RecentBoardListDto, SearchQueryDto, SearchResultDto, SpaceSummaryDto } from './search.dto';
import { SearchService } from './search.service';

@ApiTags('search')
@Controller()
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('search')
  @ApiOperation({
    operationId: 'globalSearch',
    summary: 'Global search: a key jump, work items, spaces, boards and people (SE-01)',
    description:
      'Limited to what the caller may see (P-14). Work items match by key, summary and description, recently viewed first. A key such as ptb-60 gives keyJump when the caller can see it. People are active users with name, email and time zone only (P-45). For the empty query use GET /me/recent-items, /me/recent-boards and /me/recent-spaces.',
  })
  @ApiOkResponse({ type: SearchResultDto })
  @ApiErrors(400, 401)
  find(@Query() query: SearchQueryDto, @CurrentUser() user: AuthUser): Promise<SearchResultDto> {
    return this.search.search(query.q, user);
  }

  @Post('work-items/search')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'searchWorkItems',
    summary: 'Run a query or a saved filter (SE-02, SE-03)',
    description:
      'Query text in the query language, or filterId. Results always follow the caller\'s permissions; archived items are left out. ORDER BY in the query sorts; without it the latest update comes first. Offset paging up to 100,000. 400 INVALID_FILTER gives the line and column, or the value that does not exist.',
  })
  @ApiOkResponse({ type: QuerySearchResultDto })
  @ApiErrors(400, 401, 404)
  searchItems(@Body() body: QuerySearchDto, @CurrentUser() user: AuthUser): Promise<QuerySearchResultDto> {
    return this.search.query(body, user);
  }

  @Get('me/recent-boards')
  @ApiOperation({ operationId: 'listRecentBoards', summary: 'Boards the caller opened, most recent first, up to 20', description: 'Opening a board with GET /boards/{id} records it.' })
  @ApiOkResponse({ type: RecentBoardListDto })
  @ApiErrors(401)
  recentBoards(@CurrentUser() user: AuthUser): Promise<RecentBoardListDto> {
    return this.search.recentBoards(user);
  }

  @Get('for-you/assigned')
  @ApiOperation({ operationId: 'listAssignedToMe', summary: 'For you, Assigned to me: not in a final status (P-34)', description: 'Due date soonest first, undated last, then most recent update. Archived items and spaces the caller cannot see are left out.' })
  @ApiOkResponse({ type: ForYouListDto })
  @ApiErrors(400, 401)
  assigned(@Query() query: ForYouQueryDto, @CurrentUser() user: AuthUser): Promise<ForYouListDto> {
    return this.search.assigned(query, user);
  }

  @Get('for-you/recent')
  @ApiOperation({ operationId: 'listForYouRecent', summary: 'For you, Recent: items the caller opened, most recent first, up to 50' })
  @ApiOkResponse({ type: ForYouListDto })
  @ApiErrors(401)
  recent(@CurrentUser() user: AuthUser): Promise<ForYouListDto> {
    return this.search.recent(user);
  }

  @Get('for-you/watching')
  @ApiOperation({ operationId: 'listForYouWatching', summary: 'For you, Watching: items the caller watches, most recently updated first' })
  @ApiOkResponse({ type: ForYouListDto })
  @ApiErrors(400, 401)
  watching(@Query() query: ForYouQueryDto, @CurrentUser() user: AuthUser): Promise<ForYouListDto> {
    return this.search.watching(query, user);
  }

  @Get('spaces/:key/summary')
  @ApiOperation({
    operationId: 'getSpaceSummary',
    summary: 'The Summary tab: counts and breakdowns for the whole space (U-SUM)',
    description: 'Archived items are left out. Completed counts final statuses by resolved time (P-20); due soon leaves out final statuses (P-48); "7 days" is 7 x 24 hours back and today plus 6 dates forward in the caller\'s time zone. Starred spaces and boards come from GET /me/stars.',
  })
  @ApiOkResponse({ type: SpaceSummaryDto })
  @ApiErrors(401, 403, 404)
  summary(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<SpaceSummaryDto> {
    return this.search.summary(key.toUpperCase(), user);
  }

  @Get('spaces/:key/activity')
  @ApiOperation({ operationId: 'listSpaceActivity', summary: 'Recent activity in the space: created, changed and commented, newest first (U-SUM)', description: 'Ask for limit=10, then page on with the cursor.' })
  @ApiOkResponse({ type: ActivityListDto })
  @ApiErrors(400, 401, 403, 404)
  activity(@Param('key') key: string, @Query() query: ActivityQueryDto, @CurrentUser() user: AuthUser): Promise<ActivityListDto> {
    return this.search.activity(key.toUpperCase(), query, user);
  }
}
