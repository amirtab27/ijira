import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Same depth from src/ and dist/. Real environment variables win over the file.
const envFile = resolve(__dirname, '../../.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const DEV_DATABASE_URL = 'postgres://ijira:ijira@127.0.0.1:5433/ijira';

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (url) return url;
  if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_URL is required in production');
  return DEV_DATABASE_URL;
}

/** Secure cookies need HTTPS, so development opts out; production is secure unless told otherwise. */
export function cookieSecure(): boolean {
  const value = process.env.COOKIE_SECURE;
  return value === undefined ? process.env.NODE_ENV === 'production' : value === 'true';
}

export function port(): number {
  return Number(process.env.PORT ?? 4000);
}

/**
 * Express's "trust proxy" setting, from TRUST_PROXY. Unset means the app is reached directly and client IPs come
 * from the socket. Behind a reverse proxy set it to the number of proxies ("1"), "true", or a list of addresses
 * or subnets; otherwise every request looks like it came from the proxy, so the sign-in and request limits would
 * count everyone together and the audit log would record the proxy's address.
 */
export function trustProxy(): boolean | number | string | undefined {
  const value = process.env.TRUST_PROXY?.trim();
  if (!value) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return /^\d+$/.test(value) ? Number(value) : value;
}

/** Requests allowed per client address per minute; 0 turns the limit off. On by default in production only, so test runs are not throttled. */
export function rateLimitPerMinute(): number {
  const value = process.env.RATE_LIMIT_PER_MINUTE;
  if (value !== undefined && value !== '') return Math.max(0, Number(value) || 0);
  return process.env.NODE_ENV === 'production' ? 600 : 0;
}
