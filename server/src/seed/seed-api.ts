/** A small signed-in HTTP client for the seed: it goes through the real API, so every rule applies to seeded data too. */
export class SeedApi {
  private cookie = '';

  constructor(
    private readonly baseUrl: string,
    readonly userId: number,
    readonly username: string,
  ) {}

  async signIn(password: string): Promise<this> {
    const res = await fetch(`${this.baseUrl}/api/v1/auth/sign-in`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: this.username, password }) });
    if (!res.ok) throw new Error(`Seed sign-in failed for ${this.username}: ${res.status}`);
    this.cookie = (res.headers.get('set-cookie') ?? '').split(';')[0];
    return this;
  }

  async call<T = any>(method: string, path: string, body?: unknown, expect: number[] = [200, 201, 204]): Promise<T> {
    const res = await fetch(`${this.baseUrl}/api/v1${path}`, { method, headers: { 'content-type': 'application/json', cookie: this.cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    if (!expect.includes(res.status)) throw new Error(`${this.username} ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }
  get = <T = any>(path: string) => this.call<T>('GET', path);
  post = <T = any>(path: string, body?: unknown) => this.call<T>('POST', path, body ?? {});
  patch = <T = any>(path: string, body: unknown) => this.call<T>('PATCH', path, body);
  put = <T = any>(path: string, body: unknown) => this.call<T>('PUT', path, body);
}
