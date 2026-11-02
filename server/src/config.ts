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
