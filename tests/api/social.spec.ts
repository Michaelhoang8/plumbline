/** Favorites, comments, tags and cross-origin access. */
import { test, expect, expectContract, expectError, uid } from '../support/api';

const spec = (where: string) => ({ annotation: { type: 'spec', description: where } });

test.describe('favorites', () => {
  test('FAV-01 favoriting sets favorited and counts it', spec('POST /articles/{slug}/favorite · 200'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    const r = await api.post(`articles/${art.slug}/favorite`, undefined, b.token);
    expectContract(r, 200, 'SingleArticleResponse');
    expect.soft((r.body as any)?.article?.favorited).toBe(true);
    expect.soft((r.body as any)?.article?.favoritesCount).toBe(1);
  });

  test('FAV-02 favoriting twice still counts once', spec('favorites · one per user'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    await api.post(`articles/${art.slug}/favorite`, undefined, b.token);
    const r = await api.post(`articles/${art.slug}/favorite`, undefined, b.token);
    expect.soft((r.body as any)?.article?.favoritesCount).toBe(1);
  });

  test('FAV-03 unfavoriting clears it', spec('DELETE /articles/{slug}/favorite · 200'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    await api.post(`articles/${art.slug}/favorite`, undefined, b.token);
    const r = await api.del(`articles/${art.slug}/favorite`, b.token);
    expectContract(r, 200, 'SingleArticleResponse');
    expect.soft((r.body as any)?.article?.favorited).toBe(false);
    expect.soft((r.body as any)?.article?.favoritesCount).toBe(0);
  });

  test('FAV-04 favoriting needs a token: 401 without one', spec('POST /articles/{slug}/favorite · 401'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    expectError(await api.post(`articles/${art.slug}/favorite`), 401);
  });

  test('FAV-05 favoriting an unknown article is 404', spec('POST /articles/{slug}/favorite · 404'), async ({ api }) => {
    const a = await api.register();
    expectError(await api.post(`articles/missing-${uid()}/favorite`, undefined, a.token), 404);
  });
});

test.describe('comments', () => {
  test('COM-01 commenting returns 201 and the comment', spec('POST /articles/{slug}/comments · 201'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    const r = await api.post(`articles/${art.slug}/comments`, { comment: { body: 'True to line.' } }, b.token);
    expectContract(r, 201, 'SingleCommentResponse');
    expect.soft((r.body as any)?.comment?.author?.username).toBe(b.username);
  });

  test('COM-02 comments are listed for anyone', spec('GET /articles/{slug}/comments · 200'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    await api.post(`articles/${art.slug}/comments`, { comment: { body: 'one' } }, a.token);
    await api.post(`articles/${art.slug}/comments`, { comment: { body: 'two' } }, a.token);
    const r = await api.get(`articles/${art.slug}/comments`);
    expectContract(r, 200, 'MultipleCommentsResponse');
    expect.soft(((r.body as any)?.comments ?? []).map((c: any) => c.body).sort()).toEqual(['one', 'two']);
  });

  test('COM-03 an empty comment is refused with 422', spec('NewComment · body required'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    expectError(await api.post(`articles/${art.slug}/comments`, { comment: { body: '' } }, a.token), 422, 'body', "can't be blank");
  });

  test('COM-04 deleting your own comment returns 204 and removes it', spec('DELETE /articles/{slug}/comments/{id} · 204'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    const c = await api.post(`articles/${art.slug}/comments`, { comment: { body: 'gone soon' } }, a.token);
    const id = (c.body as any)?.comment?.id;
    expect.soft((await api.del(`articles/${art.slug}/comments/${id}`, a.token)).status).toBe(204);
    const list = await api.get(`articles/${art.slug}/comments`);
    expect.soft(((list.body as any)?.comments ?? []).length).toBe(0);
  });

  test('COM-05 deleting someone else\'s comment is 403', spec('DELETE /articles/{slug}/comments/{id} · 403'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    const c = await api.post(`articles/${art.slug}/comments`, { comment: { body: 'mine' } }, a.token);
    expectError(await api.del(`articles/${art.slug}/comments/${(c.body as any)?.comment?.id}`, b.token), 403);
  });

  test('COM-06 comments on an unknown article are 404', spec('GET /articles/{slug}/comments · 404'), async ({ api }) => {
    expectError(await api.get(`articles/missing-${uid()}/comments`), 404);
  });

  test('COM-07 commenting needs a token: 401 without one', spec('POST /articles/{slug}/comments · 401'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    expectError(await api.post(`articles/${art.slug}/comments`, { comment: { body: 'anon' } }), 401);
  });
});

test.describe('tags and access', () => {
  test('TAG-01 tags used on articles are listed', spec('GET /tags · 200 TagsResponse'), async ({ api }) => {
    const a = await api.register();
    const tag = `tag${uid()}`;
    await api.article(a, { tagList: [tag] });
    const r = await api.get('tags');
    expectContract(r, 200, 'TagsResponse');
    expect.soft((r.body as any)?.tags ?? []).toContain(tag);
  });

  test('GEN-01 browsers on another origin are allowed in (CORS)', spec('cors.md · OPTIONS, Access-Control-Allow-*'), async ({ api }) => {
    const r = await api.call('OPTIONS', 'articles', {
      headers: { Origin: 'https://plumbline.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' },
    });
    expect.soft(r.status, 'the preflight succeeds').toBeLessThan(300);
    expect.soft(r.headers['access-control-allow-origin'], 'Access-Control-Allow-Origin is set').toBeTruthy();
  });
});
