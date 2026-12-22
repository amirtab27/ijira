import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, Length, Matches } from 'class-validator';
import { IsEnum, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { UserSummaryDto } from '../users/users.dto';
import { ItemPriorityDto, ItemStatusDto, ItemWorkTypeDto } from './work-items.dto';

const KEY_PATTERN = /^[A-Za-z]{2,10}-\d{1,9}$/;

// ---------- Comments (WI-07) ----------

export class CommentDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String, description: 'Rich text as HTML.' }) body!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) author!: UserSummaryDto | null;
  @ApiProperty({ type: [UserSummaryDto], description: 'People the comment mentions.' }) mentions!: UserSummaryDto[];
  @ApiProperty({ type: Boolean, description: 'Show the "edited" mark; updatedAt is its tooltip.' }) edited!: boolean;
  @ApiProperty({ type: Boolean, description: 'The caller can edit it: the author, while holding Add comments.' }) canEdit!: boolean;
  @ApiProperty({ type: Boolean, description: 'The caller can delete it: the author, or anyone with Delete work items, which only site admins hold by default (A-10, P-93).' }) canDelete!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: string;
}

export class CommentListDto extends PageInfoDto {
  @ApiProperty({ type: [CommentDto] }) items!: CommentDto[];
}

export class CommentListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' }) @IsOptional() @IsEnum(['asc', 'desc']) order: 'asc' | 'desc' = 'desc';
}

export class CreateCommentDto {
  @ApiProperty({ type: String, maxLength: 100000, description: 'Rich text as HTML. Not empty.' }) @IsString() @Length(1, 100000) body!: string;
  @ApiPropertyOptional({ type: [Number], description: 'Whom the body mentions with @. Active people who can browse the space; each gets a Direct notification (P-05).' })
  @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) mentionedUserIds?: number[];
}

export class UpdateCommentDto {
  @ApiPropertyOptional({ type: String, maxLength: 100000 }) @OmitOnly() @IsString() @Length(1, 100000) body?: string;
  @ApiPropertyOptional({ type: [Number], description: 'Replaces the mentions. Only people newly mentioned are notified.' }) @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) mentionedUserIds?: number[];
}

// ---------- Attachments (WI-08) ----------

export class AttachmentDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) filename!: string;
  @ApiProperty({ type: String, example: 'image/png' }) mimeType!: string;
  @ApiProperty({ type: Number, description: 'Bytes.' }) sizeBytes!: number;
  @ApiProperty({ type: Boolean, description: 'PNG, JPEG, GIF or WebP: show a thumbnail and preview from contentUrl.' }) isImage!: boolean;
  @ApiProperty({ type: String, example: '/api/v1/attachments/12/content', description: 'Downloads with the session cookie. Add ?inline=true for an image preview.' }) contentUrl!: string;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) uploadedBy!: UserSummaryDto | null;
  @ApiProperty({ type: Boolean, description: 'The uploader with Edit work items, or anyone with Delete work items, which only site admins hold by default (P-93).' }) canDelete!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class AttachmentListDto {
  @ApiProperty({ type: [AttachmentDto], description: 'Newest last.' }) items!: AttachmentDto[];
}

export class UploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'The file. Over 10 MB is 413 PAYLOAD_TOO_LARGE.' }) file!: unknown;
}

// ---------- Links (WI-09) ----------

export const LINK_WORDINGS = ['blocks', 'is_blocked_by', 'relates_to', 'duplicates', 'is_duplicated_by', 'clones', 'is_cloned_by'] as const;
export type LinkWording = (typeof LINK_WORDINGS)[number];

export class LinkedItemDto {
  @ApiProperty({ type: String }) key!: string;
  @ApiProperty({ type: String }) summary!: string;
  @ApiProperty({ type: ItemWorkTypeDto }) workType!: ItemWorkTypeDto;
  @ApiProperty({ type: ItemStatusDto }) status!: ItemStatusDto;
  @ApiProperty({ type: ItemPriorityDto, nullable: true }) priority!: ItemPriorityDto | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true }) assignee!: UserSummaryDto | null;
}

export class ItemLinkDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ enum: LINK_WORDINGS, enumName: 'LinkWording', description: 'How this item reads the link: "blocks", "is blocked by", "relates to", "duplicates", "is duplicated by", "clones", "is cloned by".' }) wording!: LinkWording;
  @ApiProperty({ type: LinkedItemDto }) item!: LinkedItemDto;
}

export class ItemLinkListDto {
  @ApiProperty({ type: [ItemLinkDto], description: 'Grouped by wording in the order above, then by key. Links to items the caller cannot see are left out.' }) items!: ItemLinkDto[];
}

export class CreateLinkDto {
  @ApiProperty({ enum: LINK_WORDINGS, enumName: 'LinkWording' }) @IsEnum(LINK_WORDINGS) wording!: LinkWording;
  @ApiProperty({ type: String, example: 'PTB-3', description: 'Another work item the caller can see.' }) @Trim() @Matches(KEY_PATTERN, { message: 'targetKey must be a work item key such as PTB-3' }) targetKey!: string;
}

// ---------- Watchers (U-WAT) ----------

export class WatcherListDto {
  @ApiProperty({ type: [UserSummaryDto] }) items!: UserSummaryDto[];
  @ApiProperty({ type: Number }) count!: number;
  @ApiProperty({ type: Boolean, description: 'Whether the caller is in the list.' }) watching!: boolean;
}

export class AddWatcherDto {
  @ApiPropertyOptional({ type: Number, description: 'Defaults to the caller. Adding someone else needs Edit work items.' }) @OmitOnly() @IsInt() userId?: number;
}
