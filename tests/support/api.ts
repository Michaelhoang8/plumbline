/**
 * The `api` fixture: a thin RealWorld client that records every exchange as
 * evidence (attached to the test result, and shown in the report when a check fails).
 */
import { test as base, expect, APIRequestContext, APIResponse, TestInfo } from '@playwright/test';
import { schemaErrors } from './contract';

export type Exchange = { method: string; path: string; status: number; requestBody?: unknown; body: unknown; headers: Record<string, string> };

let counter = 0;
/** A short unique suffix so tests never collide, even when run in parallel or repeated. */
export const uid = () => `${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export type User = { username: string; email: string; password: string; token: string };

export class Api {
  readonly log: Exchange[] = [];
  constructor(private request: APIRequestContext, private info: TestInfo) {}

  async call(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers ?? {}) };
    if (opts.token) headers.Authorization = `Token ${opts.token}`;
    const res: APIResponse = await this.request.fetch(path.replace(/^\//, ''), {
      method, headers, data: opts.body === undefined ? undefined : JSON.stringify(opts.body), failOnStatusCode: false,
    });
    const text = await res.text();
    let body: unknown = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* keep the raw text */ }
    const ex: Exchange = { method, path, status: res.status(), requestBody: opts.body, body, headers: res.headers() };
    this.log.push(ex);
    return ex;
  }

  get = (path: string, token?: string) => this.call('GET', path, { token });
  post = (path: string, body?: unknown, token?: string) => this.call('POST', path, { body, token });
  put = (path: string, body?: unknown, token?: string) => this.call('PUT', path, { body, token });
  del = (path: string, token?: string) => this.call('DELETE', path, { token });

  async register(prefix = 'qa'): Promise<User> {
    const id = uid();
    const u = { username: `${prefix}${id}`, email: `${prefix}${id}@example.com`, password: `pw-${id}-Secret` };
    const r = await this.post('users', { user: u });
    if (r.status < 200 || r.status > 299) throw new Error(`setup: registering a user failed (got ${r.status})`);
    return { ...u, token: (r.body as any).user.token };
  }

  async article(author: User, fields: Partial<{ title: string; description: string; body: string; tagList: string[] }> = {}) {
    const id = uid();
    const r = await this.post('articles', {
      article: { title: `Plumb ${id}`, description: `About ${id}`, body: `Body of ${id}`, tagList: [], ...fields },
    }, author.token);
    // Setup only needs the article to exist; ART-01 is the check that holds creation to 201.
    if (r.status < 200 || r.status > 299) throw new Error(`setup: creating an article failed (got ${r.status})`);
    return (r.body as any).article as { slug: string; title: string; [k: string]: unknown };
  }

  async attach() {
    await this.info.attach('exchanges.json', { body: JSON.stringify(this.log, null, 1), contentType: 'application/json' });
  }
}

export const test = base.extend<{ api: Api }>({
  api: async ({ request }, use, info) => {
    const api = new Api(request, info);
    await use(api);
    await api.attach();
  },
});

/** Expect a status code, and a body that matches the named response schema. */
export function expectContract(ex: Exchange, status: number, response?: string) {
  expect.soft(ex.status, `${ex.method} /${ex.path} should return ${status}, got ${ex.status}`).toBe(status);
  if (response) {
    const errs = schemaErrors(response, ex.body);
    expect.soft(errs, `${ex.method} /${ex.path} body should match ${response}`).toEqual([]);
  }
}

/** Expect a 4xx error with the spec's error shape and, optionally, a field message. */
export function expectError(ex: Exchange, status: number, field?: string, message?: string) {
  expect.soft(ex.status, `${ex.method} /${ex.path} should return ${status}, got ${ex.status}`).toBe(status);
  const errs = schemaErrors('GenericError', ex.body);
  expect.soft(errs, `${ex.method} /${ex.path} error body should look like {"errors": {field: [messages]}}`).toEqual([]);
  if (field && message) {
    const got = (ex.body as any)?.errors?.[field];
    expect.soft(got, `errors.${field} should contain "${message}"`).toContain(message);
  }
}

export { expect };
