/**
 * Accounts end to end on the server (story 40 matrix): the built bundle, a real
 * Postgres and an SMTP server in the test. One bundle per test: rate counters
 * live in its memory.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUTH_PATHS } from '../../../src/core/api/auth';
import { resetDatabase, startBundle, withDb, type RunningBundle } from './harness';
import { startSmtpSink, type ReceivedMail, type SmtpSink } from './smtp-sink';

const EMAIL = 'lan@example.com';
const PASSWORD = 'sao-truc-2026';
const NEW_PASSWORD = 'mat-khau-moi-2026';

let sink: SmtpSink;
let api: RunningBundle;

beforeEach(async () => {
  await resetDatabase();
  sink = await startSmtpSink();
  api = await startBundle({ SMTP_URL: sink.url, LOG_LEVEL: 'info' });
});

afterEach(async () => {
  await api.stop().catch(() => {});
  await sink.close();
});

type Send = { cookie?: string; origin?: string | null; ip?: string; headers?: Record<string, string> };

function post(path: string, body: Record<string, unknown>, { cookie, origin = api.baseUrl, ip, headers = {} }: Send = {}): Promise<Response> {
  return fetch(api.baseUrl + path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(origin === null ? {} : { origin }),
      ...(cookie === undefined ? {} : { cookie }),
      ...(ip === undefined ? {} : { 'x-forwarded-for': ip }),
      ...headers,
    },
    body: JSON.stringify(body),
    redirect: 'manual',
  });
}

const get = (path: string, cookie?: string): Promise<Response> => fetch(api.baseUrl + path, { headers: cookie === undefined ? {} : { cookie }, redirect: 'manual' });
const cookieOf = (res: Response): string => res.headers.getSetCookie().map((line) => line.split(';')[0]).join('; ');
const linkIn = (mail: ReceivedMail): string => /https?:\/\/\S+/.exec(mail.text)?.[0] ?? '';
const pathOf = (link: string): string => link.slice(api.baseUrl.length);
const answer = async (res: Response) => [res.status, await res.json()];
const me = async (cookie?: string) => (await get(AUTH_PATHS.session, cookie)).json();

const signUp = (email = EMAIL, lang = 'vi') => post(AUTH_PATHS.signUp, { name: 'Lan', email, password: PASSWORD, lang });
const signIn = (password = PASSWORD, options?: Send) => post(AUTH_PATHS.signIn, { email: EMAIL, password }, options);

async function verifiedAccount(): Promise<void> {
  await signUp();
  await get(pathOf(linkIn(await sink.mail(0))));
}

const count = (table: 'user' | 'session' | 'account' | 'verification'): Promise<number> =>
  withDb(async (db) => Number((await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM "${table}"`)).rows[0]?.n));

describe('sign up and verify', () => {
  it('sign up → mail → verify → sign in → session', async () => {
    const created = await signUp();
    expect(await answer(created)).toEqual([200, { ok: true }]);
    expect(created.headers.getSetCookie()).toEqual([]);
    expect(await answer(await signIn())).toEqual([403, { code: 'auth.unverified' }]);

    const mail = await sink.mail(0);
    expect(mail).toMatchObject({ from: 'no-reply@example.com', to: [EMAIL], subject: 'Xác nhận email cho Gió Trúc' });
    const link = linkIn(mail);
    expect(link.startsWith(`${api.baseUrl}${AUTH_PATHS.verifyEmail}?token=`)).toBe(true);

    const verified = await get(pathOf(link));
    expect([verified.status, verified.headers.get('location')]).toEqual([302, `${api.baseUrl}/?auth=verified#/signin`]);
    expect(verified.headers.getSetCookie()).toEqual([]);

    const signedIn = await signIn();
    expect(await answer(signedIn)).toEqual([200, { user: { id: expect.any(String), email: EMAIL, name: 'Lan' } }]);
    const [cookie] = signedIn.headers.getSetCookie();
    for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', `Max-Age=${30 * 24 * 3600}`]) expect(cookie).toContain(part);
    expect(await me(cookieOf(signedIn))).toMatchObject({ user: { email: EMAIL } });
    expect(await count('session')).toBe(1);
  });

  it('a registered address: same answer, a different mail, no second account', async () => {
    await verifiedAccount();
    const again = await signUp(EMAIL, 'en');
    expect(await answer(again)).toEqual([200, { ok: true }]);
    expect((await sink.mail(1)).subject).toBe('You already have a Gió Trúc account');
    expect([await count('user'), await count('account')]).toEqual([1, 1]);
  });

  it('an expired link lands on sign-in, and a resent one works', async () => {
    await signUp();
    const bad = await get(`${AUTH_PATHS.verifyEmail}?token=expired&callbackURL=${encodeURIComponent('/#/signin')}`);
    expect(bad.headers.get('location')).toBe(`${api.baseUrl}/?auth=expired#/signin`);
    expect(await answer(await post(AUTH_PATHS.resendVerification, { email: EMAIL, lang: 'vi' }))).toEqual([200, { ok: true }]);
    const good = await get(pathOf(linkIn(await sink.mail(1))));
    expect(good.headers.get('location')).toBe(`${api.baseUrl}/?auth=verified#/signin`);
  });
});

describe('sessions', () => {
  it('sign-out removes the session row and the cookie', async () => {
    await verifiedAccount();
    const cookie = cookieOf(await signIn());
    const out = await post(AUTH_PATHS.signOut, {}, { cookie });
    expect(await answer(out)).toEqual([200, { ok: true }]);
    expect(out.headers.getSetCookie().join()).toMatch(/session_token=;.*Max-Age=0/);
    expect(await count('session')).toBe(0);
    expect(await me(cookie)).toEqual({ user: null });
  });

  it('rolls the 30 days forward once a day', async () => {
    await verifiedAccount();
    const cookie = cookieOf(await signIn());
    await withDb((db) => db.query(`UPDATE session SET expires_at = now() + interval '28 days'`));
    const res = await get(AUTH_PATHS.session, cookie);
    expect(res.headers.getSetCookie().join()).toContain(`Max-Age=${30 * 24 * 3600}`);
    const days = await withDb(async (db) => Number((await db.query<{ d: string }>(`SELECT extract(epoch FROM expires_at - now()) / 86400 AS d FROM session`)).rows[0]?.d));
    expect(days).toBeGreaterThan(29.9);
  });

  it('an expired session is no session', async () => {
    await verifiedAccount();
    const cookie = cookieOf(await signIn());
    await withDb((db) => db.query(`UPDATE session SET expires_at = now() - interval '1 minute'`));
    expect(await answer(await get(AUTH_PATHS.session, cookie))).toEqual([200, { user: null }]);
  });

  it('rename and change password', async () => {
    await verifiedAccount();
    const [here, there] = [cookieOf(await signIn()), cookieOf(await signIn())];
    expect(await answer(await post(AUTH_PATHS.updateProfile, { name: 'Lan Nguyễn' }, { cookie: here }))).toEqual([200, { ok: true }]);
    expect(await me(there)).toMatchObject({ user: { name: 'Lan Nguyễn' } });
    const changed = await post(AUTH_PATHS.changePassword, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }, { cookie: here });
    expect(await answer(changed)).toEqual([200, { ok: true }]);
    expect(await me(there)).toEqual({ user: null });
    expect(await me(cookieOf(changed))).toMatchObject({ user: { name: 'Lan Nguyễn' } });
  });
});

describe('password reset', () => {
  it('mails a link that signs in, revokes the other sessions and works once', async () => {
    await verifiedAccount();
    const old = cookieOf(await signIn());
    expect(await answer(await post(AUTH_PATHS.requestReset, { email: 'nobody@example.com', lang: 'vi' }))).toEqual([200, { ok: true }]);
    expect(await answer(await post(AUTH_PATHS.requestReset, { email: EMAIL, lang: 'vi' }))).toEqual([200, { ok: true }]);
    const mail = await sink.mail(1);
    expect(mail).toMatchObject({ to: [EMAIL], subject: 'Đặt lại mật khẩu Gió Trúc' });
    const link = linkIn(mail);
    expect(link.startsWith(`${api.baseUrl}/#/reset?token=`)).toBe(true);
    const token = link.split('token=')[1] ?? '';

    const reset = await post(AUTH_PATHS.resetPassword, { token, newPassword: NEW_PASSWORD });
    expect(await answer(reset)).toEqual([200, { user: { id: expect.any(String), email: EMAIL, name: 'Lan' } }]);
    expect(await me(old)).toEqual({ user: null });
    expect(await me(cookieOf(reset))).toMatchObject({ user: { email: EMAIL } });
    expect([await count('session'), await count('verification')]).toEqual([1, 0]);
    expect((await signIn()).status).toBe(401);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
    expect(await answer(await post(AUTH_PATHS.resetPassword, { token, newPassword: PASSWORD }))).toEqual([400, { code: 'auth.linkExpired' }]);
  });

  it('proves the address of an account that never opened its verification link', async () => {
    await signUp();
    await post(AUTH_PATHS.requestReset, { email: EMAIL, lang: 'vi' });
    const token = linkIn(await sink.mail(1)).split('token=')[1] ?? '';
    expect((await post(AUTH_PATHS.resetPassword, { token, newPassword: NEW_PASSWORD })).status).toBe(200);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
  });
});

describe('protection', () => {
  it('refuses another origin, or none', async () => {
    for (const origin of ['https://evil.example', null]) {
      expect(await answer(await post(AUTH_PATHS.signUp, { name: 'Lan', email: EMAIL, password: PASSWORD }, { origin }))).toEqual([403, { code: 'auth.foreignOrigin' }]);
    }
    expect(await count('user')).toBe(0);
  });

  it('limits guesses per client address, whatever headers the client adds', async () => {
    await verifiedAccount();
    const attempt = (i: number) =>
      signIn('wrong-password', { ip: `198.51.100.${i}, 203.0.113.5`, headers: { 'x-client-ip': `198.51.100.${i}`, 'x-real-ip': `198.51.100.${i}` } });
    for (let i = 0; i < 10; i++) expect((await attempt(i)).status).toBe(401);
    const limited = await attempt(10);
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await answer(limited)).toEqual([429, { code: 'auth.rateLimited' }]);
    expect((await signIn(PASSWORD, { ip: '203.0.113.6' })).status).toBe(200);
  });

  it('a dead mail server does not show in the answer, and no secret reaches the logs', async () => {
    await signUp();
    const token = new URL(linkIn(await sink.mail(0))).searchParams.get('token') ?? '';
    await get(`${AUTH_PATHS.verifyEmail}?token=${token}&callbackURL=${encodeURIComponent('/#/signin')}`);
    const cookie = cookieOf(await signIn());
    await sink.close();
    expect(await answer(await post(AUTH_PATHS.requestReset, { email: EMAIL, lang: 'vi' }))).toEqual([200, { ok: true }]);
    await expect.poll(() => api.stdout() + api.stderr(), { timeout: 5_000 }).toContain('mail not sent');
    // A failing query names its parameters in drizzle's error.
    await withDb((db) => db.query('DROP TABLE session CASCADE'));
    expect(await answer(await signIn())).toEqual([500, { code: 'api.failed' }]);
    const logs = api.stdout() + api.stderr();
    expect(logs).toContain('Failed query');
    for (const secret of [PASSWORD, EMAIL, token, cookie.split('=')[1] ?? '']) {
      expect(secret).not.toBe('');
      expect(logs).not.toContain(secret);
    }
  });
});

describe('development seed', () => {
  // The README documents this login.
  it('adds one verified account, once, and keeps changes across restarts', async () => {
    await api.stop();
    api = await startBundle({ SEED_DEV_DATA: 'true', SMTP_URL: sink.url });
    const login = () => post(AUTH_PATHS.signIn, { email: 'dev@giotruc.test', password: 'giotruc-dev' });
    expect((await login()).status).toBe(200);
    await withDb((db) => db.query(`UPDATE "user" SET name = 'Renamed'`));
    await api.stop();
    api = await startBundle({ SEED_DEV_DATA: 'true', SMTP_URL: sink.url });
    expect([await count('user'), await count('account')]).toEqual([1, 1]);
    expect(await answer(await login())).toEqual([200, { user: expect.objectContaining({ name: 'Renamed' }) }]);
  });
});
