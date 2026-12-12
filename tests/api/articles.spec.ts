/** Articles: create, read, list, filter, page, update, delete, feed. */
import { test, expect, expectContract, expectError, uid } from '../support/api';

const spec = (where: string) => ({ annotation: { type: 'spec', description: where } });
const slugs = (r: { body: unknown }) => ((r.body as any)?.articles ?? []).map((a: any) => a.slug);

test.describe('articles', () => {
  test('ART-01 creating returns 201 and the full article', spec('POST /articles · 201 SingleArticleResponse'), async ({ api }) => {
    const a = await api.register();
    const r = await api.post('articles', { article: { title: `Level ${uid()}`, description: 'd', body: 'b', tagList: ['plumb', 'level'] } }, a.token);
    expectContract(r, 201, 'SingleArticleResponse');
    const art = (r.body as any)?.article;
    expect.soft(art?.favorited).toBe(false);
    expect.soft(art?.favoritesCount).toBe(0);
    expect.soft(art?.author?.username).toBe(a.username);
    expect.soft([...(art?.tagList ?? [])].sort()).toEqual(['level', 'plumb']);
  });

  test('ART-02 a missing title is refused with 422 "can\'t be blank"', spec('error-handling.md · required fields'), async ({ api }) => {
    const a = await api.register();
    expectError(await api.post('articles', { article: { description: 'd', body: 'b' } }, a.token), 422, 'title', "can't be blank");
  });

  test('ART-03 creating needs a token: 401 without one', spec('POST /articles · 401'), async ({ api }) => {
    expectError(await api.post('articles', { article: { title: 't', description: 'd', body: 'b' } }), 401);
  });

  test('ART-04 two articles with the same title get different slugs', spec('endpoints.md · duplicate titles must produce distinct slugs'), async ({ api }) => {
    const a = await api.register();
    const title = `Same title ${uid()}`;
    const one = await api.post('articles', { article: { title, description: 'd', body: 'b' } }, a.token);
    const two = await api.post('articles', { article: { title, description: 'd', body: 'b' } }, a.token);
    expect.soft(one.status).toBe(201);
    expect.soft(two.status, 'the second article with that title is created too').toBe(201);
    expect.soft((two.body as any)?.article?.slug).not.toBe((one.body as any)?.article?.slug);
  });

  test('ART-05 an article can be read without a token', spec('GET /articles/{slug} · 200'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    const r = await api.get(`articles/${art.slug}`);
    expectContract(r, 200, 'SingleArticleResponse');
    expect.soft((r.body as any)?.article?.body).toBe(art.body);
  });

  test('ART-06 an unknown slug is 404', spec('GET /articles/{slug} · 404'), async ({ api }) => {
    expectError(await api.get(`articles/no-such-article-${uid()}`), 404);
  });

  test('ART-07 the list is newest first', spec('endpoints.md · ordered by most recent first'), async ({ api }) => {
    const a = await api.register();
    const first = await api.article(a);
    const second = await api.article(a);
    const r = await api.get(`articles?author=${a.username}`);
    expectContract(r, 200, 'MultipleArticlesResponse');
    expect.soft(slugs(r)).toEqual([second.slug, first.slug]);
  });

  test('ART-08 list entries leave out the article body', spec('api-response-format.md · lists no longer return body'), async ({ api }) => {
    const a = await api.register();
    await api.article(a);
    const r = await api.get(`articles?author=${a.username}`);
    const entry = (r.body as any)?.articles?.[0] ?? {};
    expect.soft('body' in entry, 'no "body" key in list entries').toBe(false);
  });

  test('ART-09 filtering by tag returns only tagged articles', spec('endpoints.md · ?tag='), async ({ api }) => {
    const a = await api.register();
    const tag = `t${uid()}`;
    const tagged = await api.article(a, { tagList: [tag] });
    await api.article(a);
    const r = await api.get(`articles?tag=${tag}`);
    expect.soft(slugs(r)).toEqual([tagged.slug]);
    expect.soft((r.body as any)?.articlesCount).toBe(1);
  });

  test('ART-10 filtering by author returns only that author\'s articles', spec('endpoints.md · ?author='), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const mine = await api.article(a);
    await api.article(b);
    const r = await api.get(`articles?author=${a.username}`);
    expect.soft(slugs(r)).toEqual([mine.slug]);
  });

  test('ART-11 filtering by favorited returns what that user favorited', spec('endpoints.md · ?favorited='), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const liked = await api.article(a);
    await api.article(a);
    await api.post(`articles/${liked.slug}/favorite`, undefined, b.token);
    const r = await api.get(`articles?favorited=${b.username}`);
    expect.soft(slugs(r)).toEqual([liked.slug]);
  });

  test('ART-12 limit and offset page the list; articlesCount is the total', spec('endpoints.md · limit / offset'), async ({ api }) => {
    const a = await api.register();
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await api.article(a));
    const newestFirst = made.map((m) => m.slug).reverse();
    const page = await api.get(`articles?author=${a.username}&limit=2&offset=1`);
    expectContract(page, 200, 'MultipleArticlesResponse');
    expect.soft(slugs(page), 'items 2 and 3, newest first').toEqual(newestFirst.slice(1, 3));
    expect.soft((page.body as any)?.articlesCount, 'the total, not the page size').toBe(5);
  });

  test('ART-13 the default page size is 20', spec('openapi · limitParam default 20'), async ({ api }) => {
    const a = await api.register();
    for (let i = 0; i < 22; i++) await api.article(a);
    const r = await api.get(`articles?author=${a.username}`);
    expect.soft(slugs(r).length).toBe(20);
    expect.soft((r.body as any)?.articlesCount).toBe(22);
  });

  test('ART-14 changing the title changes the slug', spec('endpoints.md · slug updates with title'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    const r = await api.put(`articles/${art.slug}`, { article: { title: `Renamed ${uid()}` } }, a.token);
    expectContract(r, 200, 'SingleArticleResponse');
    const slug = (r.body as any)?.article?.slug;
    expect.soft(slug, 'a new slug').not.toBe(art.slug);
    expect.soft((await api.get(`articles/${slug}`)).status, 'readable at the new slug').toBe(200);
  });

  test('ART-15 updating moves updatedAt forward and keeps createdAt', spec('Article · createdAt / updatedAt'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a) as any;
    await new Promise((r) => setTimeout(r, 1100));
    const r = await api.put(`articles/${art.slug}`, { article: { body: 'new body' } }, a.token);
    const up = (r.body as any)?.article;
    expect.soft(up?.createdAt).toBe(art.createdAt);
    expect.soft(Date.parse(up?.updatedAt) > Date.parse(art.updatedAt), 'updatedAt is later').toBe(true);
  });

  test('ART-16 only the author may update: 403 for anyone else', spec('PUT /articles/{slug} · 403'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    expectError(await api.put(`articles/${art.slug}`, { article: { body: 'hijacked' } }, b.token), 403);
    expect.soft((await api.get(`articles/${art.slug}`)).body as any).toMatchObject({ article: { body: art.body } });
  });

  test('ART-17 only the author may delete: 403 for anyone else', spec('DELETE /articles/{slug} · 403'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const art = await api.article(a);
    expectError(await api.del(`articles/${art.slug}`, b.token), 403);
    expect.soft((await api.get(`articles/${art.slug}`)).status, 'the article still exists').toBe(200);
  });

  test('ART-18 deleting returns 204, then the article is gone', spec('DELETE /articles/{slug} · 204'), async ({ api }) => {
    const a = await api.register();
    const art = await api.article(a);
    const r = await api.del(`articles/${art.slug}`, a.token);
    expect.soft(r.status).toBe(204);
    expect.soft((await api.get(`articles/${art.slug}`)).status).toBe(404);
  });

  test('ART-19 the feed needs a token: 401 without one', spec('GET /articles/feed · 401'), async ({ api }) => {
    expectError(await api.get('articles/feed'), 401);
  });

  test('ART-20 the feed holds only followed authors, newest first', spec('endpoints.md · feed'), async ({ api }) => {
    const [reader, followed, stranger] = [await api.register(), await api.register(), await api.register()];
    await api.post(`profiles/${followed.username}/follow`, undefined, reader.token);
    const older = await api.article(followed);
    await api.article(stranger);
    const newer = await api.article(followed);
    const r = await api.get('articles/feed', reader.token);
    expectContract(r, 200, 'MultipleArticlesResponse');
    expect.soft(slugs(r)).toEqual([newer.slug, older.slug]);
    expect.soft(((r.body as any)?.articles ?? []).every((x: any) => x.author.following === true), 'authors show as followed').toBe(true);
  });

  test('ART-21 tagList is optional: an article without it is still created', spec('NewArticle · tagList not required'), async ({ api }) => {
    const a = await api.register();
    const r = await api.post('articles', { article: { title: `Bare ${uid()}`, description: 'd', body: 'b' } }, a.token);
    expectContract(r, 201, 'SingleArticleResponse');
    expect.soft((r.body as any)?.article?.tagList).toEqual([]);
  });
});
