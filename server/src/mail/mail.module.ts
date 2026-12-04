import { Global, Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { EmailQueueService } from './email-queue.service';
import { MailController } from './mail.controller';

@Global()
@Module({ imports: [SettingsModule], controllers: [MailController], providers: [EmailQueueService], exports: [EmailQueueService] })
export class MailModule {}
