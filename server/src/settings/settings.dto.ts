import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsString, Length, Max, Min } from 'class-validator';

export class PublicSettingsDto {
  @ApiProperty({ type: String, example: 'iJIRA', description: 'Shown in the top bar, the tab title and on sign-in (BR-01).' })
  productName!: string;

  @ApiProperty({ type: Number, example: 8, description: 'Password length rule (P-30), for client-side checks.' })
  passwordMinLength!: number;

  @ApiProperty({ type: Number, example: 128 })
  passwordMaxLength!: number;
}

export class ProductNameDto {
  @ApiProperty({ type: String, example: 'iJIRA' })
  productName!: string;
}

export class UpdateProductNameDto {
  @ApiProperty({ type: String, example: 'iJIRA', minLength: 1, maxLength: 60 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 60)
  productName!: string;
}

export class TimeSettingsDto {
  @ApiProperty({ type: Number, minimum: 1, maximum: 24, example: 8 }) @IsInt({ message: 'Enter a number from 1 to 24.' }) @Min(1, { message: 'Enter a number from 1 to 24.' }) @Max(24, { message: 'Enter a number from 1 to 24.' }) hoursPerDay!: number;
  @ApiProperty({ type: Number, minimum: 1, maximum: 7, example: 5 }) @IsInt({ message: 'Enter a number from 1 to 7.' }) @Min(1, { message: 'Enter a number from 1 to 7.' }) @Max(7, { message: 'Enter a number from 1 to 7.' }) daysPerWeek!: number;
}

export class TimeSettingsInfoDto extends TimeSettingsDto {
  @ApiProperty({ type: Boolean, description: 'Some estimate or work log exists: show "Stored times stay the same. Only how days and weeks are read and shown changes." before saving.' }) hasStoredTime!: boolean;
}
