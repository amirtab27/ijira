import { Controller, Delete, Get, HttpCode, Param, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { IdParamPipe } from '../common/id-param.pipe';
import { AvatarService, MAX_AVATAR_BYTES } from './avatar.service';
import { AvatarUploadDto, UserDto } from './users.dto';

@ApiTags('me')
@Controller()
export class AvatarController {
  constructor(private readonly avatars: AvatarService) {}

  @Post('me/avatar')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: AvatarUploadDto })
  @ApiOperation({
    operationId: 'uploadMyAvatar',
    summary: 'Upload your own photo (US-03, P-32)',
    description: 'multipart/form-data with the part named file: JPEG, PNG or WebP up to 2 MB. The type is read from the file itself. 400 for another type, 413 PAYLOAD_TOO_LARGE over 2 MB. Returns the user with the new avatarUrl.',
  })
  @ApiOkResponse({ type: UserDto })
  @ApiErrors(400, 401, 403)
  upload(@UploadedFile() file: { buffer: Buffer; size: number } | undefined, @CurrentUser() user: AuthUser): Promise<UserDto> {
    return this.avatars.upload(user.id, file);
  }

  @Delete('me/avatar')
  @HttpCode(204)
  @ApiOperation({ operationId: 'removeMyAvatar', summary: 'Go back to initials. Safe to repeat' })
  @ApiNoContentResponse()
  @ApiErrors(401, 403)
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.avatars.remove(user.id);
  }

  @Get('avatars/:id')
  @ApiOperation({ operationId: 'getUserAvatar', summary: 'The uploaded photo of any user; 404 when they use initials. Every avatarUrl that points here works as an image source' })
  @ApiProduces('image/jpeg', 'image/png', 'image/webp')
  @ApiOkResponse({ description: 'The image bytes.' })
  @ApiErrors(401, 403, 404)
  async get(@Param('id', IdParamPipe) id: number, @Res() res: Response): Promise<void> {
    const { data, mimeType } = await this.avatars.read(id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(data.length));
    res.setHeader('Content-Disposition', 'inline');
    res.end(data);
  }
}
