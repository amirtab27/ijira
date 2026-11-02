import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class PublicSettingsDto {
  @ApiProperty({ type: String, example: 'iJIRA', description: 'Shown in the top bar, the tab title and on sign-in (BR-01).' })
  productName!: string;
}

export class UpdateProductNameDto {
  @ApiProperty({ type: String, example: 'iJIRA', minLength: 1, maxLength: 60 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 60)
  productName!: string;
}
