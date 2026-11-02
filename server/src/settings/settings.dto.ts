import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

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
