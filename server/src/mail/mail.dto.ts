import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { Trim } from '../common/dto-helpers';

export class EmailStatusDto {
  @ApiProperty({ type: Boolean, description: 'MAIL_HOST is set. When false nothing is queued or sent.' }) enabled!: boolean;
  @ApiProperty({ type: String, nullable: true, example: 'smtp.example.com' }) host!: string | null;
  @ApiProperty({ type: Number, nullable: true }) port!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'The From address.' }) from!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'Seconds a burst of assignments to one person is held to go out as one email.' }) batchDelaySeconds!: number | null;
  @ApiProperty({ type: [String], description: 'The events that send email. Only "assigned" for now.' }) events!: string[];
  @ApiProperty({ type: Number, description: 'Events waiting out the batch delay.' }) waiting!: number;
  @ApiProperty({ type: Number, description: 'Messages waiting to be sent or retried.' }) pending!: number;
  @ApiProperty({ type: Number }) sent!: number;
  @ApiProperty({ type: Number, description: 'Messages given up on after every attempt failed.' }) failed!: number;
  @ApiProperty({ type: String, nullable: true, description: 'The most recent send error.' }) lastError!: string | null;
}

export class SendTestEmailDto {
  @ApiProperty({ type: String, example: 'asha@example.com', description: 'Where to send the test message.' }) @Trim() @IsString() @Length(3, 254) to!: string;
}

export class SendTestEmailResultDto {
  @ApiProperty({ type: Boolean }) sent!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Why it was not sent, in words, from the SMTP server or the settings.' }) error!: string | null;
}
