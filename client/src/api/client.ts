import createClient, { type Client, type ClientOptions } from 'openapi-fetch';
import type { components, paths } from './schema';

/** Schemas from the contract, by name. schema.d.ts is generated: run `npm run gen:api -w client`. */
export type ApiSchemas = components['schemas'];
export type ApiPaths = paths;
type ErrorResponse = ApiSchemas['ErrorResponseDto'];
type FieldError = ApiSchemas['FieldErrorDto'];

export type ApiClient = Client<paths>;

/** Wrong sign-in details are also a 401, but mean "try again", not "signed out". */
const SIGN_IN_PATH = '/api/v1/auth/sign-in';
/** 403 code while the user must choose a new password (P-30). */
export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED';

export interface SessionHandlers {
  /** Any call but sign-in answered 401, as after the 8 h idle timeout. */
  onUnauthorized?: () => void;
  /** The server refused a call until the user sets a new password. */
  onPasswordChangeRequired?: () => void;
}
let handlers: SessionHandlers = {};

/** The shell sets these to send the user to sign-in, or to the new-password step. */
export function setSessionHandlers(next: SessionHandlers): void {
  handlers = next;
}

export function createApiClient(options: ClientOptions = {}): ApiClient {
  // Looks fetch up per call, so tests and tools can replace it after this module loads.
  const client = createClient<paths>({ baseUrl: globalThis.location?.origin ?? '', credentials: 'same-origin', fetch: (request) => globalThis.fetch(request), ...options });
  client.use({
    async onResponse({ response, schemaPath }) {
      if (response.status === 401 && schemaPath !== SIGN_IN_PATH) handlers.onUnauthorized?.();
      if (response.status === 403 && handlers.onPasswordChangeRequired) {
        const body: unknown = await response.clone().json().catch(() => null);
        if (isErrorResponse(body) && body.code === PASSWORD_CHANGE_REQUIRED) handlers.onPasswordChangeRequired();
      }
      return undefined;
    },
  });
  return client;
}

/** The app's client. Requests are same-origin; Vite proxies /api to the server in development. */
export const api = createApiClient();

/** Code used when a response carries no contract error body, such as a proxy failure. */
export const UNEXPECTED_RESPONSE = 'UNEXPECTED_RESPONSE';
/** Code used when the request never reached the server. */
export const NETWORK_ERROR = 'NETWORK_ERROR';

/** A failed API call, in the contract's error shape (PLAN.md 6.1). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors: FieldError[];
  /** Facts the screen needs for a few errors, such as the boards using a field. */
  readonly details?: Record<string, unknown>;

  constructor(status: number, body: ErrorResponse) {
    super(body.message);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code;
    this.fieldErrors = body.fieldErrors;
    this.details = body.details;
  }

  /** The message for one request field, for showing under its input. */
  fieldError(field: string): string | undefined {
    return this.fieldErrors.find((e) => e.field === field)?.message;
  }
}

function isErrorResponse(value: unknown): value is ErrorResponse {
  const v = value as Partial<ErrorResponse> | null | undefined;
  return typeof v?.code === 'string' && typeof v.message === 'string';
}

/** Awaits an api call and returns its data, or throws ApiError. Suits React Query functions. */
export async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await call;
  } catch (cause) {
    throw new ApiError(0, {
      code: NETWORK_ERROR,
      message: cause instanceof Error ? cause.message : String(cause),
      fieldErrors: [],
    });
  }
  const { data, error, response } = result;
  if (response.ok) return data as T;
  if (isErrorResponse(error)) {
    throw new ApiError(response.status, { ...error, fieldErrors: error.fieldErrors ?? [] });
  }
  throw new ApiError(response.status, {
    code: UNEXPECTED_RESPONSE,
    message: response.statusText,
    fieldErrors: [],
  });
}
