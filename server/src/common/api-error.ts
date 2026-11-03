import { HttpException, HttpStatus } from '@nestjs/common';

export type FieldError = { field: string; message: string };

/** The one way handlers report failure. The exception filter renders it as ErrorResponseDto. */
export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors: FieldError[] = [],
    /** Extra structured facts for the client, such as the sub-tasks that block a sprint. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message, status);
  }

  static badRequest(code: string, message: string) {
    return new ApiError(HttpStatus.BAD_REQUEST, code, message);
  }
  static validation(fieldErrors: FieldError[]) {
    return new ApiError(HttpStatus.BAD_REQUEST, 'VALIDATION_FAILED', 'The request has invalid fields.', fieldErrors);
  }
  static unauthenticated() {
    return new ApiError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sign in to continue.');
  }
  static forbidden(message = 'You do not have permission to do this.', code = 'FORBIDDEN') {
    return new ApiError(HttpStatus.FORBIDDEN, code, message);
  }
  /** Also the answer for anything the caller may not know exists (section 6.1 of the plan). */
  static notFound(message = 'Not found.') {
    return new ApiError(HttpStatus.NOT_FOUND, 'NOT_FOUND', message);
  }
  static conflict(code: string, message: string) {
    return new ApiError(HttpStatus.CONFLICT, code, message);
  }
  static unavailable(message: string) {
    return new ApiError(HttpStatus.SERVICE_UNAVAILABLE, 'SERVICE_UNAVAILABLE', message);
  }
}
