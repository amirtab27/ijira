import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { rateLimit } from './common/rate-limit';
import { rateLimitPerMinute, trustProxy } from './config';

export const API_PREFIX = 'api/v1';

/** Shared by main.ts, the OpenAPI generator and the tests, so all three see the same app. */
export function configureApp(app: INestApplication) {
  const proxy = trustProxy();
  if (proxy !== undefined) (app as INestApplication & { set: (k: string, v: unknown) => void }).set('trust proxy', proxy);
  app.setGlobalPrefix(API_PREFIX);
  app.use(helmet());
  app.use(rateLimit(rateLimitPerMinute()));
  app.use(cookieParser());
  // API responses hold private data, so no browser or proxy should keep a copy.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  return app;
}
