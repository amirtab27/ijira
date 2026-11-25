import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsObject, IsOptional, IsString, Length, Matches, ValidateNested } from 'class-validator';
import { EmptyAsAbsent, IsEnum, OmitOnly, Trim } from '../common/dto-helpers';
import { PageInfoDto, PageQueryDto } from '../common/pagination';
import { FIELD_TYPES } from './values';

export const TYPE_ENUM = FIELD_TYPES as unknown as string[];

export class OptionDto {
  @ApiProperty({ type: Number, description: 'Stored values refer to this; it never changes or gets reused.' }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ type: Boolean, description: 'Hidden from choosers while work items that hold it keep it (the way to retire an option).' }) disabled!: boolean;
  @ApiProperty({ type: Number, description: 'Work items holding it.' }) itemCount!: number;
}

export class OptionInputDto {
  @ApiPropertyOptional({ type: Number, description: 'An existing option to keep; omit for a new one.' }) @OmitOnly() @IsInt() id?: number;
  @ApiProperty({ type: String, minLength: 1, maxLength: 80 }) @Trim() @IsString() @Length(1, 80, { message: 'Option must be 1 to 80 characters' }) name!: string;
  @ApiPropertyOptional({ type: Boolean, default: false }) @OmitOnly() @IsBoolean() disabled?: boolean;
}

export class CustomFieldDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: TYPE_ENUM, enumName: 'CustomFieldType', description: 'Fixed once created.' }) type!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Shown as helper text under the field.' }) description!: string | null;
  @ApiProperty({ type: [OptionDto], description: 'Select types only, in order.' }) options!: OptionDto[];
  @ApiProperty({ type: [String], description: 'Keys of the spaces it applies to.' }) spaceKeys!: string[];
  @ApiProperty({ type: Number, description: 'Work items with a value.' }) itemCount!: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}

export class CustomFieldLookupItemDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: TYPE_ENUM, enumName: 'CustomFieldType' }) type!: string;
}

export class CustomFieldLookupDto {
  @ApiProperty({ type: [CustomFieldLookupItemDto], description: 'Name order.' }) items!: CustomFieldLookupItemDto[];
}

export class CustomFieldListDto extends PageInfoDto {
  @ApiProperty({ type: [CustomFieldDto] }) items!: CustomFieldDto[];
}

export class CustomFieldListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 100 }) @EmptyAsAbsent() @IsOptional() @IsString() @Length(1, 100) search?: string;
  @ApiPropertyOptional({ enum: TYPE_ENUM, enumName: 'CustomFieldType' }) @IsOptional() @IsEnum(TYPE_ENUM) type?: string;
}

export class CreateCustomFieldDto {
  @ApiProperty({ type: String, minLength: 1, maxLength: 60, description: 'Unique site-wide, ignoring case; not a standard field name or a query keyword.' }) @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name!: string;
  @ApiProperty({ enum: TYPE_ENUM, enumName: 'CustomFieldType' }) @IsEnum(TYPE_ENUM) type!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @IsString() @Length(0, 200) description?: string | null;
  @ApiPropertyOptional({ type: [String], description: 'Select types: at least one option, in order. Names are unique within the field.' }) @OmitOnly() @IsArray() @ArrayMaxSize(500) @IsString({ each: true }) options?: string[];
}

export class UpdateCustomFieldDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: 60 }) @OmitOnly() @Trim() @IsString() @Length(1, 60, { message: 'Name must be 1 to 60 characters' }) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 200 }) @IsOptional() @IsString() @Length(0, 200) description?: string | null;
  @ApiPropertyOptional({ type: [OptionInputDto], description: 'Select types: the whole ordered list. Options left out are deleted, which is refused (409 OPTION_IN_USE) while work items hold them; disable instead.' })
  @OmitOnly() @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => OptionInputDto) options?: OptionInputDto[];
}

// ---------- Contexts ----------

export class ContextDto {
  @ApiProperty({ type: Number }) id!: number;
  @ApiProperty({ type: String }) spaceKey!: string;
  @ApiProperty({ type: String }) spaceName!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'Null: all work types of the space.' }) workTypeId!: number | null;
  @ApiProperty({ type: String, nullable: true }) workTypeName!: string | null;
  @ApiProperty({ description: 'In the same shape as a value on a work item (an option id for select, and so on); null for none.', nullable: true, example: null }) defaultValue!: unknown;
}

export class ContextListDto {
  @ApiProperty({ type: [ContextDto] }) items!: ContextDto[];
}

export class CreateContextDto {
  @ApiProperty({ type: String, example: 'PTB' }) @Matches(/^[A-Za-z]{2,10}$/) spaceKey!: string;
  @ApiPropertyOptional({ type: [Number], description: 'Work types of that space; empty or omitted means all work types.' }) @OmitOnly() @IsArray() @ArrayMaxSize(50) @IsInt({ each: true }) workTypeIds?: number[];
  @ApiPropertyOptional({ description: 'Prefills new work items. Checked like a value.', nullable: true }) @IsOptional() defaultValue?: unknown;
}

export class UpdateContextDto {
  @ApiPropertyOptional({ description: 'Null clears the default.', nullable: true }) @IsOptional() defaultValue?: unknown;
}

// ---------- A work type's custom fields (space settings, Fields page) ----------

export class TypeFieldDto {
  @ApiProperty({ type: Number }) fieldId!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: TYPE_ENUM, enumName: 'CustomFieldType' }) type!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: [OptionDto], description: 'For choosers: filter out disabled ones.' }) options!: OptionDto[];
  @ApiProperty({ type: Boolean }) shown!: boolean;
  @ApiProperty({ type: Boolean, description: 'A required field is always shown.' }) required!: boolean;
  @ApiProperty({ type: Boolean, description: 'False for a checkbox, which always has a value.' }) canRequire!: boolean;
  @ApiProperty({ description: 'The context default that prefills the create dialog.', nullable: true, example: null }) defaultValue!: unknown;
}

export class TypeFieldListDto {
  @ApiProperty({ type: [TypeFieldDto], description: 'Shown fields in order, then the rest that apply to this work type.' }) items!: TypeFieldDto[];
}

export class TypeFieldInputDto {
  @ApiProperty({ type: Number }) @IsInt() fieldId!: number;
  @ApiProperty({ type: Boolean }) @IsBoolean() required!: boolean;
}

export class SaveTypeFieldsDto {
  @ApiProperty({ type: [TypeFieldInputDto], description: 'The shown fields, in order. Fields left out are hidden; their values are kept.' }) @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => TypeFieldInputDto) fields!: TypeFieldInputDto[];
}

// ---------- On a work item ----------

export class ItemCustomFieldDto {
  @ApiProperty({ type: Number }) fieldId!: number;
  @ApiProperty({ type: String }) name!: string;
  @ApiProperty({ enum: TYPE_ENUM, enumName: 'CustomFieldType' }) type!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: Boolean, description: 'Required fields appear in Details and cannot be cleared.' }) required!: boolean;
  @ApiProperty({ type: [OptionDto], description: 'Select types: the options, disabled ones flagged.' }) options!: OptionDto[];
  @ApiProperty({
    nullable: true,
    description:
      'text, paragraph, url: string. number: number. date: "YYYY-MM-DD". datetime: ISO instant. select: the option id. multiselect: option ids. checkbox: boolean. user: user id. labels: strings. Null when empty. Send values in this shape.',
    example: null,
  })
  value!: unknown;
  @ApiProperty({ type: String, nullable: true, description: 'The value as text (option names, person name, Yes or No), ready to show.' }) display!: string | null;
}

export class CustomFieldValuesDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description: 'Values by field id, for example {"12": 3, "15": "text"}. Only fields that apply to the work type; null clears. A required field cannot be cleared (400 REQUIRED_FIELD_MISSING).',
  })
  @IsOptional() @IsObject() customFields?: Record<string, unknown>;
}
