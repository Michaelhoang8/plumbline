/**
 * Registration, login and the current user.
 * Rules come from the OpenAPI spec and the backend docs (endpoints.md, error-handling.md).
 */
import { test, expect, expectContract, expectError, uid } from '../support/api';

const spec = (where: string) => ({ annotation: { type: 'spec', description: where } });

test.describe('users and authentication', () => {
  test('AUTH-01 registering returns 201 and the new user with a token', spec('POST /users · 201 UserResponse'), async ({ api }) => {
    const id = uid();
    const r = await api.post('users', { user: { username: `new${id}`, email: `new${id}@example.com`, password: 'pw-123456' } });
    expectContract(r, 201, 'UserResponse');
    const user = (r.body as any)?.user;
    expect.soft(user?.username).toBe(`new${id}`);
    expect.soft(user?.email).toBe(`new${id}@example.com`);
    expect.soft(typeof user?.token === 'string' && user.token.length > 10, 'a token is returned').toBe(true);
  });

  test('AUTH-02 a new user starts with a null bio and image', spec('api-response-format.md · Users'), async ({ api }) => {
    const id = uid();
    const r = await api.post('users', { user: { username: `nul${id}`, email: `nul${id}@example.com`, password: 'pw-123456' } });
    expect.soft((r.body as any)?.user?.bio, 'bio is null, not "" or missing').toBeNull();
    expect.soft((r.body as any)?.user?.image, 'image is null, not "" or missing').toBeNull();
  });

  test('AUTH-03 a taken username is refused with 409', spec('POST /users · 409 · "has already been taken"'), async ({ api }) => {
    const a = await api.register();
    const r = await api.post('users', { user: { username: a.username, email: `other${uid()}@example.com`, password: 'pw-123456' } });
    expectError(r, 409, 'username', 'has already been taken');
  });

  test('AUTH-04 a taken email is refused with 409', spec('POST /users · 409 · "has already been taken"'), async ({ api }) => {
    const a = await api.register();
    const r = await api.post('users', { user: { username: `other${uid()}`, email: a.email, password: 'pw-123456' } });
    expectError(r, 409, 'email', 'has already been taken');
  });

  test('AUTH-05 a missing email is refused with 422 "can\'t be blank"', spec('error-handling.md · can\'t be blank'), async ({ api }) => {
    const r = await api.post('users', { user: { username: `noemail${uid()}`, password: 'pw-123456' } });
    expectError(r, 422, 'email', "can't be blank");
  });

  test('AUTH-06 an empty username is refused with 422 "can\'t be blank"', spec('error-handling.md · can\'t be blank'), async ({ api }) => {
    const r = await api.post('users', { user: { username: '', email: `blank${uid()}@example.com`, password: 'pw-123456' } });
    expectError(r, 422, 'username', "can't be blank");
  });

  test('AUTH-07 a malformed email is refused with 422 "is invalid"', spec('error-handling.md · is invalid'), async ({ api }) => {
    const r = await api.post('users', { user: { username: `bad${uid()}`, email: 'not-an-email', password: 'pw-123456' } });
    expectError(r, 422, 'email', 'is invalid');
  });

  test('AUTH-08 logging in returns 200 and the user', spec('POST /users/login · 200 UserResponse'), async ({ api }) => {
    const a = await api.register();
    const r = await api.post('users/login', { user: { email: a.email, password: a.password } });
    expectContract(r, 200, 'UserResponse');
    expect.soft((r.body as any)?.user?.username).toBe(a.username);
  });

  test('AUTH-09 a wrong password is refused with 401', spec('POST /users/login · 401'), async ({ api }) => {
    const a = await api.register();
    const r = await api.post('users/login', { user: { email: a.email, password: 'wrong-password' } });
    expectError(r, 401);
  });

  test('AUTH-10 logging in with a malformed email is refused with 422', spec('error-handling.md · email must be valid on login'), async ({ api }) => {
    const r = await api.post('users/login', { user: { email: 'nope', password: 'pw-123456' } });
    expectError(r, 422, 'email', 'is invalid');
  });

  test('AUTH-11 the current user needs a token: 401 without one', spec('GET /user · 401'), async ({ api }) => {
    expectError(await api.get('user'), 401);
  });

  test('AUTH-12 a forged token is refused with 401', spec('GET /user · 401'), async ({ api }) => {
    expectError(await api.get('user', 'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MX0.forged-signature'), 401);
  });

  test('AUTH-13 the current user is returned for a valid token', spec('GET /user · 200 UserResponse'), async ({ api }) => {
    const a = await api.register();
    const r = await api.get('user', a.token);
    expectContract(r, 200, 'UserResponse');
    expect.soft((r.body as any)?.user?.email).toBe(a.email);
  });

  test('AUTH-14 updating bio and image is saved and returned', spec('PUT /user · 200 UserResponse'), async ({ api }) => {
    const a = await api.register();
    const r = await api.put('user', { user: { bio: 'Plumb and level', image: 'https://example.com/me.png' } }, a.token);
    expectContract(r, 200, 'UserResponse');
    const again = await api.get('user', a.token);
    expect.soft((again.body as any)?.user?.bio).toBe('Plumb and level');
    expect.soft((again.body as any)?.user?.image).toBe('https://example.com/me.png');
  });

  test('AUTH-15 a new password works for the next login', spec('PUT /user · accepted fields include password'), async ({ api }) => {
    const a = await api.register();
    const put = await api.put('user', { user: { password: 'brand-new-password' } }, a.token);
    expect.soft(put.status).toBe(200);
    const ok = await api.post('users/login', { user: { email: a.email, password: 'brand-new-password' } });
    expect.soft(ok.status, 'the new password logs in').toBe(200);
    const old = await api.post('users/login', { user: { email: a.email, password: a.password } });
    expect.soft(old.status, 'the old password no longer does').toBe(401);
  });

  test('AUTH-16 updating to a malformed email is refused with 422', spec('error-handling.md · email when provided must be valid'), async ({ api }) => {
    const a = await api.register();
    expectError(await api.put('user', { user: { email: 'still-not-an-email' } }, a.token), 422, 'email', 'is invalid');
  });

  test('AUTH-17 responses are JSON', spec('api-response-format.md · Content-Type: application/json'), async ({ api }) => {
    const r = await api.get('tags');
    expect.soft(r.headers['content-type'] ?? '', 'Content-Type is application/json').toMatch(/^application\/json/);
  });
});
