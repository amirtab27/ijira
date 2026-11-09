import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { Trim } from '../common/dto-helpers';
import { UserSummaryDto } from '../users/users.dto';

const WEB_ADDRESS = /^https?:\/\/[^\s/$.?#][^\s]*$/i;

export class PageLinkDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, example: 'https://example.com/spec' }) url!: string;
  @ApiProperty({ type: String, description: 'The title, or the address\'s host when none was given.' }) title!: string;
  @ApiProperty({ type: String, nullable: true, description: 'The title as typed; null when none.' }) rawTitle!: string | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) addedBy!: UserSummaryDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class PageLinkListDto {
  @ApiProperty({ type: [PageLinkDto], description: 'Oldest first.' }) items!: PageLinkDto[];
}

export class CreatePageLinkDto {
  @ApiProperty({ type: String, maxLength: 2048, description: 'http or https only: "Enter a web address starting with http:// or https://."' })
  @Trim() @IsString() @Length(1, 2048) @Matches(WEB_ADDRESS, { message: 'Enter a web address starting with http:// or https://.' }) url!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @Trim() @IsString() @Length(0, 200) title?: string | null;
}

export class UpdatePageLinkDto {
  @ApiPropertyOptional({ type: String, maxLength: 2048 }) @IsOptional() @Trim() @IsString() @Length(1, 2048) @Matches(WEB_ADDRESS, { message: 'Enter a web address starting with http:// or https://.' }) url?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @Trim() @IsString() @Length(0, 200) title?: string | null;
}
