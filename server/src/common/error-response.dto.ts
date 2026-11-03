import { applyDecorators } from '@nestjs/common';
import { ApiExtraModels, ApiProperty, ApiPropertyOptional, ApiResponse } from '@nestjs/swagger';

export class FieldErrorDto {
  @ApiProperty({ type: String, example: 'productName', description: 'Dotted path of the field in the request.' })
  field!: string;

  @ApiProperty({ type: String, example: 'productName must be shorter than or equal to 60 characters' })
  message!: string;
}

export class ErrorResponseDto {
  @ApiProperty({ type: String, example: 'VALIDATION_FAILED', description: 'Stable machine-readable code.' })
  code!: string;

  @ApiProperty({ type: String, example: 'The request has invalid fields.' })
  message!: string;

  @ApiProperty({ type: [FieldErrorDto], description: 'Empty unless the error concerns specific fields.' })
  fieldErrors!: FieldErrorDto[];

  @ApiPropertyOptional({ type: 'object', additionalProperties: true, description: 'Present on a few errors, such as SPRINT_HAS_OPEN_SUBTASKS, with the facts the screen needs.' })
  details?: Record<string, unknown>;
}

const DESCRIPTIONS: Record<number, string> = {
  400: 'Invalid request',
  401: 'Not signed in',
  403: 'Signed in but not permitted',
  404: 'Not found, or not visible to this user',
  409: 'Conflict with current state',
  429: 'Too many failed attempts',
  503: 'A dependency is unavailable',
};

/** Declares error responses on an operation, all with the shared shape. */
export function ApiErrors(...statuses: (keyof typeof DESCRIPTIONS)[]) {
  return applyDecorators(
    ApiExtraModels(ErrorResponseDto),
    ...statuses.map((status) => ApiResponse({ status, description: DESCRIPTIONS[status], type: ErrorResponseDto })),
  );
}
