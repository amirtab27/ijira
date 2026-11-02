import { Transform } from 'class-transformer';
import { ValidateIf } from 'class-validator';

export const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** Unlike @IsOptional, this still refuses null: for fields that may be left out but have no empty state. */
export const OmitOnly = () => ValidateIf((_, value) => value !== undefined);
export const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
