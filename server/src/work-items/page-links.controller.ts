import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { CreatePageLinkDto, PageLinkDto, PageLinkListDto, UpdatePageLinkDto } from './page-links.dto';
import { PageLinksService } from './page-links.service';

@ApiTags('links')
@Controller()
export class PageLinksController {
  constructor(private readonly links: PageLinksService) {}

  @Get('work-items/:key/page-links')
  @ApiOperation({ operationId: 'listPageLinks', summary: 'Linked pages of a work item (IN-03)' })
  @ApiOkResponse({ type: PageLinkListDto })
  @ApiErrors(401, 403, 404)
  list(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<PageLinkListDto> {
    return this.links.list(key, user);
  }

  @Post('work-items/:key/page-links')
  @ApiOperation({ operationId: 'createPageLink', summary: 'Link a web page. Needs Edit work items', description: 'http or https addresses only (400 with the field message otherwise). 409 LINK_EXISTS: "That page is already linked." Recorded in history.' })
  @ApiCreatedResponse({ type: PageLinkDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('key') key: string, @Body() body: CreatePageLinkDto, @CurrentUser() user: AuthUser): Promise<PageLinkDto> {
    return this.links.create(key, body, user);
  }

  @Patch('page-links/:id')
  @ApiOperation({ operationId: 'updatePageLink', summary: 'Edit the address or title of a linked page. Needs Edit work items' })
  @ApiOkResponse({ type: PageLinkDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdatePageLinkDto, @CurrentUser() user: AuthUser): Promise<PageLinkDto> {
    return this.links.update(id, body, user);
  }

  @Delete('page-links/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deletePageLink', summary: 'Remove a linked page, with no confirmation (IN-03). Needs Edit work items' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.links.remove(id, user);
  }
}
