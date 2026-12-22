import { describe, expect, it, vi } from 'vitest';
import { createAuthClient } from './client';

const answer = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const clientOf = (reply: () => Promise<Response>) => {
  const fetchFn = vi.fn<typeof fetch>(reply);
  return { client: createAuthClient(fetchFn), fetchFn };
};
const user = { id: 'u1', email: 'lan@example.com', name: 'Lan' };

describe('auth client', () => {
  it('posts JSON to our own origin and returns the user only', async () => {
    const { client, fetchFn } = clientOf(async () => answer(200, { user: { ...user, token: 'secret' } }));
    expect(await client.signIn({ email: user.email, password: 'sao-truc-2026' })).toEqual({ ok: true, value: user });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('/api/auth/sign-in/email');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{"email":"lan@example.com","password":"sao-truc-2026"}' });
  });

  it('session: a user, or null when the server says so', async () => {
    expect(await clientOf(async () => answer(200, { user })).client.session()).toEqual({ ok: true, value: user });
    expect(await clientOf(async () => answer(200, { user: null })).client.session()).toEqual({ ok: true, value: null });
  });

  it.each(['<!doctype html><title>Gió Trúc</title>', 'null', '{}', { user: { id: 1 } }])('session: a 200 that is not our answer (%j) is a failed check', async (body) => {
    expect(await clientOf(async () => answer(200, body)).client.session()).toMatchObject({ ok: false, error: { code: 'api.failed' } });
  });

  it.each([
    [401, { code: 'auth.invalidCredentials' }, 'auth.invalidCredentials'],
    [429, 'slow down', 'auth.rateLimited'],
    [502, '<html>', 'api.failed'],
    [400, { code: 'something.else' }, 'api.failed'],
  ])('%s %j → %s', async (status, body, code) => {
    expect(await clientOf(async () => answer(status, body)).client.signOut()).toMatchObject({ ok: false, error: { code } });
  });

  it('no answer at all is network.offline', async () => {
    const { client } = clientOf(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await client.signOut()).toMatchObject({ ok: false, error: { code: 'network.offline' } });
  });
});
