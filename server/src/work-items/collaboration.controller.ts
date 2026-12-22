import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { AttachmentsService, MAX_ATTACHMENT_BYTES, UploadedFile as UploadedFileType } from './attachments.service';
import {
  AddWatcherDto,
  AttachmentDto,
  AttachmentListDto,
  CommentDto,
  CommentListDto,
  CommentListQueryDto,
  CreateCommentDto,
  CreateLinkDto,
  ItemLinkListDto,
  UpdateCommentDto,
  UploadDto,
  WatcherListDto,
} from './collaboration.dto';
import { CommentsService } from './comments.service';
import { LinksService } from './links.service';
import { WatchersService } from './watchers.service';

@ApiTags('comments')
@Controller()
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Get('work-items/:key/comments')
  @ApiOperation({ operationId: 'listComments', summary: 'Comments, newest first by default (WI-07)' })
  @ApiOkResponse({ type: CommentListDto })
  @ApiErrors(400, 401, 403, 404)
  list(@Param('key') key: string, @Query() query: CommentListQueryDto, @CurrentUser() user: AuthUser): Promise<CommentListDto> {
    return this.comments.list(key, query, user);
  }

  @Post('work-items/:key/comments')
  @ApiOperation({
    operationId: 'createComment',
    summary: 'Add a comment',
    description:
      'Needs Add comments. The commenter becomes a watcher (P-36). Each mentioned person gets a Direct notification, and watchers a Watching one (P-05). 409 ITEM_ARCHIVED, SPACE_ARCHIVED.',
  })
  @ApiCreatedResponse({ type: CommentDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('key') key: string, @Body() body: CreateCommentDto, @CurrentUser() user: AuthUser): Promise<CommentDto> {
    return this.comments.create(key, body, user);
  }

  @Patch('comments/:id')
  @ApiOperation({ operationId: 'updateComment', summary: 'Edit your own comment; it then shows "edited"' })
  @ApiOkResponse({ type: CommentDto })
  @ApiErrors(400, 401, 403, 404, 409)
  update(@Param('id', IdParamPipe) id: number, @Body() body: UpdateCommentDto, @CurrentUser() user: AuthUser): Promise<CommentDto> {
    return this.comments.update(id, body, user);
  }

  @Delete('comments/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteComment', summary: 'Delete your own comment, or any comment with the Delete work items permission, which only site admins hold by default (A-10, P-93)' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.comments.remove(id, user);
  }
}

@ApiTags('attachments')
@Controller()
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get('work-items/:key/attachments')
  @ApiOperation({ operationId: 'listAttachments', summary: 'Attachments of a work item, oldest first (WI-08)' })
  @ApiOkResponse({ type: AttachmentListDto })
  @ApiErrors(401, 403, 404)
  list(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<AttachmentListDto> {
    return this.attachments.list(key, user);
  }

  @Post('work-items/:key/attachments')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: UploadDto })
  @ApiOperation({
    operationId: 'uploadAttachment',
    summary: 'Attach one file, up to 10 MB (WI-08)',
    description: 'multipart/form-data with the part named file. Needs Edit work items. 413 PAYLOAD_TOO_LARGE over 10 MB: show "{file} is over 10 MB. Choose a smaller file." 400 for an empty file. Send one request per file.',
  })
  @ApiCreatedResponse({ type: AttachmentDto })
  @ApiErrors(400, 401, 403, 404, 409)
  upload(@Param('key') key: string, @UploadedFile() file: UploadedFileType | undefined, @CurrentUser() user: AuthUser): Promise<AttachmentDto> {
    return this.attachments.upload(key, file, user);
  }

  @Get('attachments/:id/content')
  @ApiOperation({
    operationId: 'downloadAttachment',
    summary: 'The file',
    description: 'A download by default. PNG, JPEG, GIF and WebP open in the page with ?inline=true; every other type is always a download.',
  })
  @ApiProduces('application/octet-stream', 'image/png', 'image/jpeg')
  @ApiOkResponse({ description: 'The file bytes.' })
  @ApiErrors(401, 403, 404)
  async content(@Param('id', IdParamPipe) id: number, @Query('inline') inline: string | undefined, @CurrentUser() user: AuthUser, @Res() res: Response): Promise<void> {
    const file = await this.attachments.content(id, user);
    const disposition = file.inline && inline === 'true' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', file.inline ? file.mimeType : 'application/octet-stream');
    res.setHeader('Content-Length', String(file.size));
    res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(file.filename)}`);
    file.stream.on('error', () => res.destroy());
    file.stream.pipe(res);
  }

  @Delete('attachments/:id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteAttachment', summary: 'Remove an attachment: the uploader with Edit work items, or an Administrator of the space' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('id', IdParamPipe) id: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.attachments.remove(id, user);
  }
}

@ApiTags('links')
@Controller('work-items/:key/links')
export class LinksController {
  constructor(private readonly links: LinksService) {}

  @Get()
  @ApiOperation({ operationId: 'listLinks', summary: 'Linked work items, grouped by wording (WI-09)' })
  @ApiOkResponse({ type: ItemLinkListDto })
  @ApiErrors(401, 403, 404)
  list(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<ItemLinkListDto> {
    return this.links.list(key, user);
  }

  @Post()
  @ApiOperation({
    operationId: 'createLink',
    summary: 'Link to another work item',
    description: 'Needs Edit work items on this item. The other item shows the inverse wording. 409 LINK_EXISTS. Returns the updated list.',
  })
  @ApiCreatedResponse({ type: ItemLinkListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  create(@Param('key') key: string, @Body() body: CreateLinkDto, @CurrentUser() user: AuthUser): Promise<ItemLinkListDto> {
    return this.links.create(key, body, user);
  }

  @Delete(':linkId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteLink', summary: 'Remove a link from both items' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('key') key: string, @Param('linkId', IdParamPipe) linkId: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.links.remove(key, linkId, user);
  }
}

@ApiTags('watchers')
@Controller('work-items/:key/watchers')
export class WatchersController {
  constructor(private readonly watchers: WatchersService) {}

  @Get()
  @ApiOperation({ operationId: 'listWatchers', summary: 'Who watches this item (U-WAT)' })
  @ApiOkResponse({ type: WatcherListDto })
  @ApiErrors(401, 403, 404)
  list(@Param('key') key: string, @CurrentUser() user: AuthUser): Promise<WatcherListDto> {
    return this.watchers.list(key, user);
  }

  @Post()
  @HttpCode(200)
  @ApiOperation({ operationId: 'addWatcher', summary: 'Watch (no body), or add someone else with Edit work items. Safe to repeat' })
  @ApiOkResponse({ type: WatcherListDto })
  @ApiErrors(400, 401, 403, 404, 409)
  add(@Param('key') key: string, @Body() body: AddWatcherDto, @CurrentUser() user: AuthUser): Promise<WatcherListDto> {
    return this.watchers.add(key, body.userId, user);
  }

  @Delete(':userId')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeWatcher', summary: 'Stop watching (your own id), or remove someone with Edit work items. Safe to repeat' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403, 404, 409)
  async remove(@Param('key') key: string, @Param('userId', IdParamPipe) userId: number, @CurrentUser() user: AuthUser): Promise<void> {
    await this.watchers.remove(key, userId, user);
  }
}
