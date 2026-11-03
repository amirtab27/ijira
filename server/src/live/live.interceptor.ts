import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import { LiveEvents } from './live-events.service';

/** Every successful write announces itself, so no service has to remember to (N-LIVE). */
@Injectable()
export class LiveInterceptor implements NestInterceptor {
  constructor(private readonly live: LiveEvents) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request>();
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next.handle();
    return next.handle().pipe(
      tap((body) => {
        void this.live.fromRequest(String(req.route?.path ?? ''), { ...(req.params as Record<string, string>) }, body);
      }),
    );
  }
}
