import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { UserSummaryDto } from '../users/users.dto';

export class IqlFieldDto {
  @ApiProperty({ type: String, example: 'fixVersion', description: 'Quote it when it has spaces: "Story Points".' }) name!: string;
  @ApiProperty({ type: [String] }) aliases!: string[];
  @ApiProperty({ type: String, enum: ['reference', 'user', 'text', 'key', 'date', 'number', 'duration', 'labels', 'bool', 'sprint'], description: 'How values are read and which suggestions apply.' }) kind!: string;
  @ApiProperty({ type: [String], description: 'The operators allowed, in the editor\'s spelling: = != ~ !~ > >= < <= IN, NOT IN, IS EMPTY, IS NOT EMPTY.' }) operators!: string[];
  @ApiProperty({ type: Boolean, description: 'Can follow ORDER BY.' }) sortable!: boolean;
  @ApiProperty({ type: [String], description: 'Functions that can give this field a value.' }) functions!: string[];
  @ApiProperty({ type: Boolean, description: 'A custom field (WI-03).' }) custom!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'The custom field\'s id, for customFieldIds and cf:{id} columns; null for standard fields.' }) id!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'The custom field\'s type (text, select, ...); null for standard fields.' }) customType!: string | null;
}

export class IqlFunctionDto {
  @ApiProperty({ type: String, example: 'membersOf' }) name!: string;
  @ApiProperty({ type: String, example: '"group name"' }) args!: string;
  @ApiProperty({ type: String }) returns!: string;
  @ApiProperty({ type: String }) description!: string;
}

export class IqlMetadataDto {
  @ApiProperty({ type: [IqlFieldDto], description: 'Standard fields and every custom field, so a new field is searchable without a release.' }) fields!: IqlFieldDto[];
  @ApiProperty({ type: [IqlFunctionDto] }) functions!: IqlFunctionDto[];
  @ApiProperty({ type: [String], example: ['AND', 'OR', 'NOT', 'ORDER BY', 'ASC', 'DESC'] }) keywords!: string[];
}

export class ValidateQueryDto {
  @ApiProperty({ type: String, maxLength: 5000, description: 'Query text; empty is valid and means all work items.' }) @IsString() @Length(0, 5000) query!: string;
}

export class IqlIssueDto {
  @ApiProperty({ type: Number }) line!: number;
  @ApiProperty({ type: Number }) column!: number;
  @ApiProperty({ type: String, example: 'expected a value.' }) message!: string;
  @ApiProperty({ type: String, example: 'Line 1, column 18: expected a value.' }) text!: string;
}

export class ValidationResultDto {
  @ApiProperty({ type: Boolean }) valid!: boolean;
  @ApiProperty({ type: [IqlIssueDto], description: 'The first problem; empty when valid. Syntax errors stop at the first; unknown values are all listed.' }) errors!: IqlIssueDto[];
}

export class IqlValuesQueryDto {
  @ApiProperty({ type: String, example: 'status' }) @IsString() @Length(1, 100) field!: string;
  @ApiPropertyOptional({ type: String, description: 'What has been typed so far.' }) @IsOptional() @IsString() @Length(0, 100) prefix?: string;
}

export class IqlValueDto {
  @ApiProperty({ type: String, description: 'Insert this; quote it when it has spaces.' }) value!: string;
  @ApiProperty({ type: String, nullable: true, description: 'A second line such as a key or a user\'s name.' }) detail!: string | null;
  @ApiProperty({ type: UserSummaryDto, nullable: true, description: 'For people, the avatar.' }) user!: UserSummaryDto | null;
}

export class IqlValueListDto {
  @ApiProperty({ type: [IqlValueDto], description: 'Up to 10 in the visible spaces.' }) items!: IqlValueDto[];
}
