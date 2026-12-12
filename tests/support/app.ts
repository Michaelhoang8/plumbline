/**
 * Browser fixtures for the end-to-end tests.
 *
 * The RealWorld Angular frontend has its API address built in
 * (https://api.realworld.show/api). Every request to it is answered by the
 * backend under test instead (E2E_API), so the frontend runs unmodified and no
 * test traffic ever reaches the public demo server. Anything else off-site
 * (web fonts) is blocked to keep runs deterministic.
 */
import { test as base, expect, Page } from '@playwright/test';
import { uid } from './api';

const API = (process.env.E2E_API ?? 'http://127.0.0.1:8001/api').replace(/\/$/, '');
const BUILT_IN = 'https://api.realworld.show/api';

export type Person = { username: string; email: string; password: string };

export const person = (prefix = 'e2e'): Person => {
  const id = uid();
  return { username: `${prefix}${id}`, email: `${prefix}${id}@example.com`, password: `pw-${id}-Secret` };
};

/** Page objects for the screens the journeys use. */
export class Conduit {
  constructor(readonly page: Page) {}

  async register(p: Person) {
    await this.page.goto('/register');
    await expect(this.page.getByRole('heading', { name: 'Sign up' })).toBeVisible();
    await this.page.locator('input[name="username"]').fill(p.username);
    await this.page.locator('input[name="email"]').fill(p.email);
    await this.page.locator('input[name="password"]').fill(p.password);
    await this.page.getByRole('button', { name: 'Sign up' }).click();
    await expect(this.navbarUser(p.username)).toBeVisible();
  }

  async login(p: Pick<Person, 'email' | 'password'>) {
    await this.page.goto('/login');
    await this.page.locator('input[name="email"]').fill(p.email);
    await this.page.locator('input[name="password"]').fill(p.password);
    await this.page.getByRole('button', { name: 'Sign in' }).click();
  }

  navbarUser(username: string) {
    return this.page.locator('.navbar').getByRole('link', { name: username });
  }

  async publish(a: { title: string; description: string; body: string; tags?: string[] }) {
    await this.page.goto('/editor');
    await this.page.locator('input[name="title"]').fill(a.title);
    await this.page.locator('input[name="description"]').fill(a.description);
    await this.page.locator('textarea[name="body"]').fill(a.body);
    for (const t of a.tags ?? []) {
      await this.page.locator('input[placeholder="Enter tags"]').fill(t);
      await this.page.keyboard.press('Enter');
    }
    await this.page.getByRole('button', { name: 'Publish Article' }).click();
    await expect(this.page.locator('.article-page h1')).toHaveText(a.title);
    return this.page.url();
  }

  async logout() {
    await this.page.goto('/settings');
    await this.page.getByRole('button', { name: 'Or click here to logout' }).click();
  }
}

/** Send the frontend's API calls to the backend under test, and block everything else off-site. */
export async function wireApi(page: Page, calls: string[] = []) {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (route) => route.abort());
  await page.route(`${BUILT_IN}/**`, async (route) => {
    const target = API + route.request().url().slice(BUILT_IN.length);
    calls.push(`${route.request().method()} ${target.slice(API.length)}`);
    // When a test ends or the page moves on while a call is in flight, the browser drops the request;
    // answering it then is pointless and must not fail the test.
    try {
      await route.fulfill({ response: await route.fetch({ url: target }) });
    } catch (e) {
      if (!/disposed|closed|Target page, context or browser has been closed/i.test(String(e))) throw e;
    }
  });
}

export const test = base.extend<{ app: Conduit; apiCalls: string[]; second: () => Promise<Conduit> }>({
  apiCalls: async ({}, use) => use([]),
  page: async ({ page, apiCalls }, use) => {
    await wireApi(page, apiCalls);
    await use(page);
  },
  app: async ({ page }, use) => use(new Conduit(page)),
  /** A second, separate browser session: another reader. */
  second: async ({ browser }, use, info) => {
    const contexts: import('@playwright/test').BrowserContext[] = [];
    await use(async () => {
      const ctx = await browser.newContext({ baseURL: info.project.use.baseURL });
      contexts.push(ctx);
      const page = await ctx.newPage();
      await wireApi(page);
      return new Conduit(page);
    });
    for (const c of contexts) await c.close();
  },
});

export { expect };
