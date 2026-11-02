import { HttpStatus } from '@nestjs/common';
import { ApiError } from './api-error';

export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = (err ?? {}) as { code?: string; constraint?: string };
  return e.code === '23505' && (!constraint || e.constraint === constraint);
}

export function fieldConflict(code: string, field: string, message: string): ApiError {
  return new ApiError(HttpStatus.CONFLICT, code, message, [{ field, message }]);
}

/** Runs a write and turns a clash on the named unique index into a 409 on the name field. */
export async function nameMustBeFree<T>(constraint: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (err) {
    if (isUniqueViolation(err, constraint)) throw fieldConflict('NAME_TAKEN', 'name', 'That name is already in use.');
    throw err;
  }
}
