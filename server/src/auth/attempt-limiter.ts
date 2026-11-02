import { Injectable } from '@nestjs/common';

const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 10_000;

type Window = { failures: number; resetAt: number };

/**
 * Counts failed password attempts per key in a fixed window. Held in memory, so it resets on restart and is
 * per process: enough for the single container P-11 runs today.
 */
@Injectable()
export class AttemptLimiter {
  private readonly windows = new Map<string, Window>();

  isBlocked(key: string, limit: number): boolean {
    const window = this.windows.get(key);
    return !!window && window.resetAt > Date.now() && window.failures >= limit;
  }

  recordFailure(key: string): void {
    const now = Date.now();
    const window = this.windows.get(key);
    if (window && window.resetAt > now) {
      window.failures++;
      return;
    }
    if (this.windows.size >= MAX_KEYS) this.evict(now);
    this.windows.delete(key);
    this.windows.set(key, { failures: 1, resetAt: now + WINDOW_MS });
  }

  clear(key: string): void {
    this.windows.delete(key);
  }

  reset(): void {
    this.windows.clear();
  }

  private evict(now: number): void {
    for (const [key, window] of this.windows) if (window.resetAt <= now) this.windows.delete(key);
    // A map iterates in insertion order, and every window lasts the same time, so the first key is the nearest to expiry.
    if (this.windows.size >= MAX_KEYS) this.windows.delete(this.windows.keys().next().value as string);
  }
}
