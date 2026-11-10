import type { NextFunction, Request, Response } from 'express';

/**
 * A fixed-window request limit per client address (N-SEC). Held in memory like the sign-in limiter, so each server
 * process counts on its own. Answers 429 in the shared error shape with Retry-After.
 */
export function rateLimit(limit: number, windowMs = 60_000, now: () => number = Date.now) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction) => {
    if (limit <= 0 || req.path.endsWith('/health')) return next();
    const t = now();
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
    const key = req.ip ?? 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(key, entry);
    }
    entry.count++;
    if (entry.count <= limit) return next();
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((entry.resetAt - t) / 1000))));
    res.status(429).json({ code: 'RATE_LIMITED', message: 'Too many requests. Wait a moment and try again.', fieldErrors: [] });
  };
}
