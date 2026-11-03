import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ApiErrors } from '../common/error-response.dto';
import { SpaceAccess } from '../spaces/space-access.service';
import { LiveEvents } from './live-events.service';

@ApiTags('live')
@Controller('spaces/:key/events')
export class LiveController {
  constructor(
    private readonly live: LiveEvents,
    private readonly access: SpaceAccess,
  ) {}

  @Get()
  @ApiOperation({
    operationId: 'streamSpaceEvents',
    summary: 'Server-sent events: something in this space changed (N-LIVE)',
    description:
      'Open with EventSource (the session cookie is sent). Event "changed" carries {itemKeys, boardIds, at}: reload the board, backlog or item view when yours is listed, debounced. Changes arrive within a second of the write. Event "heartbeat" every 25 s. Needs Browse space; 404 otherwise, as a normal error before the stream starts.',
  })
  @ApiProduces('text/event-stream')
  @ApiOkResponse({ description: 'text/event-stream' })
  @ApiErrors(401, 403, 404)
  async events(@Param('key') key: string, @CurrentUser() user: AuthUser, @Req() req: Request, @Res() res: Response): Promise<void> {
    // Checked before any header is written, so a refusal is an ordinary JSON error.
    const { space } = await this.access.browse(key.toUpperCase(), user);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(': connected\n\n');
    const sub = this.live.stream(space.id).subscribe((e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`));
    const close = () => {
      sub.unsubscribe();
      res.end();
    };
    req.on('close', close);
  }
}
