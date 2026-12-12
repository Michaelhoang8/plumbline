/** Profiles and following. */
import { test, expect, expectContract, expectError, uid } from '../support/api';

const spec = (where: string) => ({ annotation: { type: 'spec', description: where } });

test.describe('profiles', () => {
  test('PROF-01 a profile is public, and not followed when anonymous', spec('GET /profiles/{username} · 200 ProfileResponse'), async ({ api }) => {
    const a = await api.register();
    const r = await api.get(`profiles/${a.username}`);
    expectContract(r, 200, 'ProfileResponse');
    expect.soft((r.body as any)?.profile?.following).toBe(false);
  });

  test('PROF-02 an unknown profile is 404', spec('GET /profiles/{username} · 404'), async ({ api }) => {
    expectError(await api.get(`profiles/nobody${uid()}`), 404);
  });

  test('PROF-03 following returns the profile with following = true', spec('POST /profiles/{username}/follow · 200'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    const r = await api.post(`profiles/${b.username}/follow`, undefined, a.token);
    expectContract(r, 200, 'ProfileResponse');
    expect.soft((r.body as any)?.profile?.following).toBe(true);
    const seen = await api.get(`profiles/${b.username}`, a.token);
    expect.soft((seen.body as any)?.profile?.following, 'the follow is remembered').toBe(true);
  });

  test('PROF-04 unfollowing sets following back to false', spec('DELETE /profiles/{username}/follow · 200'), async ({ api }) => {
    const [a, b] = [await api.register(), await api.register()];
    await api.post(`profiles/${b.username}/follow`, undefined, a.token);
    const r = await api.del(`profiles/${b.username}/follow`, a.token);
    expectContract(r, 200, 'ProfileResponse');
    expect.soft((r.body as any)?.profile?.following).toBe(false);
  });

  test('PROF-05 following needs a token: 401 without one', spec('POST /profiles/{username}/follow · 401'), async ({ api }) => {
    const b = await api.register();
    expectError(await api.post(`profiles/${b.username}/follow`), 401);
  });

  test('PROF-06 following an unknown user is 404', spec('POST /profiles/{username}/follow · 404'), async ({ api }) => {
    const a = await api.register();
    expectError(await api.post(`profiles/nobody${uid()}/follow`, undefined, a.token), 404);
  });
});
