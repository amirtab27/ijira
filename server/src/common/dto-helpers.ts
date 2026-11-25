import { Transform } from 'class-transformer';
import { IsEnum as ClassIsEnum, ValidateIf, ValidationOptions } from 'class-validator';

export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** Unlike @IsOptional, this still refuses null: for fields that may be left out but have no empty state. */
export const OmitOnly = () => ValidateIf((_, value) => value !== undefined);
export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @IsEnum that names the allowed values in its message. class-validator lists nothing when the allowed values are a plain
 * array ("must be one of the following values: "), which tells the caller nothing.
 */
export const IsEnum = (entity: object, options?: ValidationOptions) => {
  const values = (Array.isArray(entity) ? entity : Object.values(entity)).filter((v) => typeof v === 'string' || typeof v === 'number');
  return ClassIsEnum(entity, { message: `$property must be one of: ${values.join(', ')}`, ...options });
};

/** An empty query parameter ("?search=") means the same as leaving it out. */
export const EmptyAsAbsent = () => Transform(({ value }) => (value === '' ? undefined : value));
