/**
 * End-to-end journeys through the real RealWorld Angular frontend, in a real
 * browser, against a real backend.
 */
import AxeBuilder from '@axe-core/playwright';
import { test, expect, person } from '../support/app';
import { uid } from '../support/api';

const spec = (where: string) => ({ annotation: { type: 'spec', description: where } });

test.describe('journeys', () => {
  test('E2E-01 a new reader can sign up and is signed in', spec('frontend · Register'), async ({ app, page }) => {
    const p = person();
    await app.register(p);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.navbar').getByRole('link', { name: 'New Article' })).toBeVisible();
  });

  test('E2E-02 a wrong password shows an error and stays signed out', spec('frontend · Login errors'), async ({ app, page }) => {
    const p = person();
    await app.register(p);
    await app.logout();
    await app.login({ email: p.email, password: 'not-the-password' });
    await expect(page.locator('.error-messages')).toBeVisible();
    await expect(page.locator('.navbar').getByRole('link', { name: 'Sign in' })).toBeVisible();
  });

  test('E2E-03 publishing an article shows it with its tags and rendered Markdown', spec('frontend · Editor'), async ({ app, page }) => {
    await app.register(person());
    const title = `Level line ${uid()}`;
    await app.publish({ title, description: 'Checked twice', body: '## True to line\n\nA **bold** claim.', tags: ['plumb', 'qa'] });
    await expect(page.locator('.article-content h2')).toHaveText('True to line');
    await expect(page.locator('.article-content strong')).toHaveText('bold');
    await expect(page.locator('.article-page .tag-list')).toContainText('plumb');
    await expect(page.locator('.article-page .tag-list')).toContainText('qa');
  });

  test('E2E-04 a comment can be posted and deleted', spec('frontend · Comments'), async ({ app, page }) => {
    await app.register(person());
    await app.publish({ title: `Comment on me ${uid()}`, description: 'd', body: 'b' });
    await page.locator('textarea[placeholder="Write a comment..."]').fill('Measured and level.');
    await page.getByRole('button', { name: 'Post Comment' }).click();
    const posted = page.locator('.card:not(.comment-form) .card-block');
    await expect(posted).toHaveText('Measured and level.');
    // The trash icon is an Ionicons glyph loaded from a CDN, which these tests block
    // (no off-site traffic), so it has no size to click; fire its click handler directly.
    await page.locator('.mod-options .ion-trash-a').dispatchEvent('click');
    await expect(posted).toHaveCount(0);
  });

  test('E2E-05 another reader can favorite an article', spec('frontend · Favorite'), async ({ app, second }) => {
    await app.register(person());
    const url = await app.publish({ title: `Worth a star ${uid()}`, description: 'd', body: 'b' });
    const reader = await second();
    await reader.register(person('fan'));
    await reader.page.goto(url);
    await reader.page.locator('.article-page button', { hasText: /Favorite/ }).first().click();
    const unfav = reader.page.locator('.article-page button', { hasText: /Unfavorite/ }).first();
    await expect(unfav).toBeVisible();
    await expect(unfav).toContainText('1');
  });

  test('E2E-06 following an author puts their articles in Your Feed', spec('frontend · Follow + Your Feed'), async ({ app, page }) => {
    const author = person('auth');
    await app.register(author);
    const title = `For followers ${uid()}`;
    const url = await app.publish({ title, description: 'd', body: 'b' });
    await app.logout();
    await app.register(person('reader'));
    await page.goto(url);
    await page.getByRole('button', { name: new RegExp(`Follow ${author.username}`) }).first().click();
    await expect(page.getByRole('button', { name: new RegExp(`Unfollow ${author.username}`) }).first()).toBeVisible();
    await page.goto('/?feed=following');
    await expect(page.locator('.article-preview h1', { hasText: title })).toBeVisible();
  });

  test('E2E-07 a bio saved in settings shows on the profile', spec('frontend · Settings + Profile'), async ({ app, page }) => {
    const p = person();
    await app.register(p);
    await page.goto('/settings');
    await page.locator('textarea[name="bio"]').fill('Tests things for a living.');
    await page.getByRole('button', { name: 'Update Settings' }).click();
    await page.goto(`/profile/${p.username}`);
    await expect(page.locator('.user-info')).toContainText('Tests things for a living.');
  });

  test('E2E-08 signing out forgets the session', spec('frontend · Logout'), async ({ app, page }) => {
    const p = person();
    await app.register(p);
    await app.logout();
    await page.reload();
    await expect(page.locator('.navbar').getByRole('link', { name: 'Sign in' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('jwtToken'))).toBeNull();
  });

  test('E2E-09 script in an article body never runs', spec('security · rendered Markdown is sanitised'), async ({ app, page }) => {
    await app.register(person());
    await app.publish({ title: `Untrusted ${uid()}`, description: 'd',
      body: 'Hello <img src="x" onerror="window.__pwned = 1"> <script>window.__pwned = 2</script> [x](javascript:window.__pwned=3)' });
    await page.locator('.article-content a', { hasText: 'x' }).click({ trial: true }).catch(() => {});
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as any).__pwned ?? null)).toBeNull();
  });
});

test.describe('accessibility', () => {
  for (const [id, path, setup] of [
    ['A11Y-01', '/', false],
    ['A11Y-02', '/login', false],
    ['A11Y-03', '/editor', true],
  ] as const) {
    test(`${id} ${path} has no serious or critical accessibility problems`, spec('WCAG 2.1 A/AA via axe-core'), async ({ app, page }, info) => {
      if (setup) await app.register(person());
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      const bad = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      await info.attach('axe.json', { body: JSON.stringify(bad.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 5).map((n) => n.target) })), null, 1), contentType: 'application/json' });
      expect.soft(bad.map((v) => `${v.impact}: ${v.id} (${v.nodes.length}) ${v.help}`)).toEqual([]);
    });
  }
});
