import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { ApiError } from './api-error';
import type { ErrorResponseDto } from './error-response.dto';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

/** Every error leaves the API in one shape. Anything unexpected is logged and hidden from the caller. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.render(exception);
    if (status >= 500) this.logger.error(exception instanceof Error ? (exception.stack ?? exception.message) : String(exception));
    if (res.headersSent) {
      res.end();
      return;
    }
    res.status(status).json(body);
  }

  private render(exception: unknown): { status: number; body: ErrorResponseDto } {
    if (exception instanceof ApiError) {
      const { code, message, fieldErrors, details } = exception;
      return { status: exception.getStatus(), body: { code, message, fieldErrors, ...(details ? { details } : {}) } };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return { status, body: { code: this.codeFor(status), message: exception.message, fieldErrors: [] } };
    }
    // Errors from Express middleware, such as the body parser, carry a client-error status but are not HttpExceptions.
    const status = (exception as { status?: unknown } | null)?.status;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      return { status, body: { code: this.codeFor(status), message: 'The request could not be read.', fieldErrors: [] } };
    }
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code: 'INTERNAL_ERROR', message: 'Something went wrong.', fieldErrors: [] },
    };
  }

  private codeFor(status: number): string {
    return CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST');
  }
}
