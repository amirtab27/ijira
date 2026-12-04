import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireSiteRole } from '../auth/auth.decorators';
import { ApiErrors } from '../common/error-response.dto';
import { MAIL_EVENTS } from './mail-events';
import { EmailQueueService } from './email-queue.service';
import { EmailStatusDto, SendTestEmailDto, SendTestEmailResultDto } from './mail.dto';

@ApiTags('settings')
@Controller('settings/email')
@RequireSiteRole('admin')
export class MailController {
  constructor(private readonly queue: EmailQueueService) {}

  @Get()
  @ApiOperation({ operationId: 'getEmailStatus', summary: 'Whether email is on, its non-secret settings and the queue. Site admins only', description: 'Settings come from the environment (docs/RUN.md); the password is never returned.' })
  @ApiOkResponse({ type: EmailStatusDto })
  @ApiErrors(401, 403)
  async status(): Promise<EmailStatusDto> {
    const s = await this.queue.status();
    return {
      enabled: s.cfg !== null, host: s.cfg?.host ?? null, port: s.cfg?.port ?? null, from: s.cfg?.from ?? null, batchDelaySeconds: s.cfg?.batchDelaySeconds ?? null,
      events: Object.entries(MAIL_EVENTS).filter(([, e]) => e.enabledByDefault).map(([k]) => k), waiting: s.waiting, pending: s.pending, sent: s.sent, failed: s.failed, lastError: s.lastError,
    };
  }

  @Post('test')
  @HttpCode(200)
  @ApiOperation({ operationId: 'sendTestEmail', summary: 'Send one test message now, outside the queue, to check the settings. Site admins only', description: '200 with sent false and the reason when the SMTP server refuses; the request itself does not fail.' })
  @ApiOkResponse({ type: SendTestEmailResultDto })
  @ApiErrors(400, 401, 403)
  test(@Body() body: SendTestEmailDto): Promise<SendTestEmailResultDto> {
    return this.queue.sendTest(body.to);
  }
}
