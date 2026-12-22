/** The account routes over the real Better Auth configuration, with an in-memory database and mailer. */
import { memoryAdapter } from 'better-auth/adapters/memory';
import { afterEach, describe, expect, it } from 'vitest';
import { AUTH_PATHS } from '../../../src/core/api/auth';
import { buildApp } from '../app';
import { createAuth, RATE_LIMITS } from '../auth';
import type { Mail } from '../mail/mailer';

const ORIGIN = 'https://localhost:8443';
const PASSWORD = 'sao-truc-2026';

type Row = Record<string, unknown>;
type Options = { send?: (mail: Mail) => Promise<void> };
type Post = { cookie?: string; origin?: string | null; ip?: string; headers?: Record<string, string> };

/** Better Auth keeps its rate counters per process, so each test's app gets its own client address. */
let clients = 0;

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function setup({ send }: Options = {}) {
  const db: Record<'user' | 'session' | 'account' | 'verification', Row[]> = { user: [], session: [], account: [], verification: [] };
  const mails: Mail[] = [];
  const clientIp = `203.0.113.${++clients}`;
  const logs: string[] = [];
  const app = buildApp({
    publicOrigin: ORIGIN,
    pingDb: async () => {},
    logger: { level: 'info', stream: { write: (line) => logs.push(line) } },
    createAuth: (log) =>
      createAuth({
        database: memoryAdapter(db),
        publicOrigin: ORIGIN,
        secret: 'unit-test-secret-0123456789-abcdef',
        mailer: {
          send: async (mail) => {
            mails.push(mail);
            await send?.(mail);
          },
          close: () => {},
        },
        log,
      }),
  });
  cleanups.push(() => app.close());

  const post = (url: string, payload: Row, { cookie, origin = ORIGIN, ip = clientIp, headers = {} }: Post = {}) =>
    app.inject({
      method: 'POST',
      url,
      payload,
      headers: { ...(origin === null ? {} : { origin }), ...(cookie === undefined ? {} : { cookie }), 'x-forwarded-for': ip, ...headers },
    });
  const get = (url: string, cookie?: string) => app.inject({ method: 'GET', url, headers: { 'x-forwarded-for': clientIp, ...(cookie === undefined ? {} : { cookie }) } });

  const signUp = (email = 'lan@example.com', extra: Row = {}) => post(AUTH_PATHS.signUp, { name: 'Lan', email, password: PASSWORD, lang: 'vi', ...extra });
  const linkIn = (mail: Mail | undefined): string => mail?.text.match(/https:\/\/\S+/)?.[0] ?? '';
  const open = (link: string) => get(link.slice(ORIGIN.length));
  async function verified(email = 'lan@example.com') {
    await signUp(email);
    await open(linkIn(mails.at(-1)));
    mails.length = 0;
  }
  async function signIn(email = 'lan@example.com', password = PASSWORD, options: Post = {}) {
    const res = await post(AUTH_PATHS.signIn, { email, password }, options);
    return { res, cookie: cookieOf(res) };
  }
  return { app, db, mails, logs, post, get, signUp, linkIn, open, verified, signIn };
}

function cookieOf(res: { cookies: { name: string; value: string }[] }): string {
  return res.cookies.filter((c) => c.value !== '').map((c) => `${c.name}=${c.value}`).join('; ');
}

describe('sign up and verify', () => {
  it('creates an unverified account, mails a link and gives no session', async () => {
    const t = setup();
    const res = await t.signUp(' Lan@Example.com ');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(t.db.user).toMatchObject([{ email: 'lan@example.com', name: 'Lan', emailVerified: false }]);
    expect(t.db.session).toHaveLength(0);
    expect(t.mails).toHaveLength(1);
    expect(t.mails[0]).toMatchObject({ to: 'lan@example.com', subject: 'Xác nhận email cho Gió Trúc' });
    expect(t.linkIn(t.mails[0])).toMatch(/^https:\/\/localhost:8443\/api\/auth\/verify-email\?token=/);
    expect(t.mails[0]?.text).not.toContain('Lan');
  });

  it('mails in English when the app is in English', async () => {
    const t = setup();
    await t.signUp('lan@example.com', { lang: 'en' });
    expect(t.mails[0]?.subject).toBe('Confirm your email for Gió Trúc');
  });

  it('answers the same for a registered address and mails its owner instead', async () => {
    const t = setup();
    await t.verified();
    const taken = await t.signUp();
    const fresh = await t.signUp('new@example.com');
    expect([taken.statusCode, taken.body, taken.headers['set-cookie']]).toEqual([fresh.statusCode, fresh.body, fresh.headers['set-cookie']]);
    expect(t.db.user).toHaveLength(2);
    expect(t.mails[0]).toMatchObject({ to: 'lan@example.com', subject: 'Bạn đã có tài khoản Gió Trúc' });
  });

  it('never waits for the mail server, whether or not a mail goes out', async () => {
    let release = () => {};
    const stuck = new Promise<void>((resolve) => (release = resolve));
    const t = setup({ send: () => stuck });
    expect((await t.signUp()).statusCode).toBe(200);
    expect((await t.post(AUTH_PATHS.resendVerification, { email: 'lan@example.com' })).statusCode).toBe(200);
    expect(t.mails).toHaveLength(2);
    release();
  });

  it('a failed mail changes nothing in the answer and logs only a code', async () => {
    const t = setup({
      send: async (mail) => {
        throw Object.assign(new Error(`550 no such user ${mail.to} ${mail.text}`), { code: 'EENVELOPE' });
      },
    });
    expect((await t.signUp()).json()).toEqual({ ok: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const logged = t.logs.join('');
    expect(logged).toContain('EENVELOPE');
    expect(logged).not.toMatch(/lan@example\.com|token=/);
  });

  it('the link verifies, does not sign in and lands on sign-in', async () => {
    const t = setup();
    await t.signUp();
    const res = await t.open(t.linkIn(t.mails[0]));
    expect(res.statusCode).toBe(302);
    expect(res.headers.location).toBe(`${ORIGIN}/?auth=verified#/signin`);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(t.db.user[0]?.emailVerified).toBe(true);
  });

  it('a bad or missing token lands on sign-in as expired; a foreign callback goes to the Library', async () => {
    const t = setup();
    for (const url of ['?token=nope&callbackURL=/%23/library', '?callbackURL=/%23/signin', '']) {
      expect((await t.get(AUTH_PATHS.verifyEmail + url)).headers.location).toBe(`${ORIGIN}/?auth=expired#/signin`);
    }
    await t.signUp();
    const token = new URL(t.linkIn(t.mails[0])).searchParams.get('token') ?? '';
    const res = await t.get(`${AUTH_PATHS.verifyEmail}?token=${encodeURIComponent(token)}&callbackURL=${encodeURIComponent('https://evil.example/#/signin')}`);
    expect(res.headers.location).toBe(`${ORIGIN}/?auth=verified#/library`);
  });

  it('resend answers the same for unknown, unverified and verified addresses', async () => {
    const t = setup();
    await t.verified('done@example.com');
    await t.signUp('waiting@example.com');
    t.mails.length = 0;
    const answers = [];
    for (const email of ['nobody@example.com', 'waiting@example.com', 'done@example.com']) {
      const res = await t.post(AUTH_PATHS.resendVerification, { email, lang: 'vi' });
      answers.push([res.statusCode, res.body]);
    }
    expect(answers).toEqual(Array(3).fill([200, '{"ok":true}']));
    expect(t.mails.map((m) => m.to)).toEqual(['waiting@example.com']);
  });

  it.each([
    { name: '  ' },
    { name: 'x'.repeat(61) },
    { email: 'lan' },
    { password: '1234567' },
    { password: 'x'.repeat(129) },
    { password: 12345678 },
  ])('refuses %j', async (bad) => {
    const t = setup();
    const res = await t.signUp('lan@example.com', bad);
    expect([res.statusCode, res.json()]).toEqual([400, { code: 'auth.invalidInput' }]);
    expect(t.db.user).toHaveLength(0);
  });

  it('ignores fields it does not name', async () => {
    const t = setup();
    await t.signUp('lan@example.com', { emailVerified: true, image: 'https://x.example/a.png', id: 'mine' });
    expect(t.db.user[0]).toMatchObject({ emailVerified: false });
    expect(t.db.user[0]?.id).not.toBe('mine');
    expect(JSON.stringify(t.db.user)).not.toContain('x.example');
  });
});

describe('sign in, session, sign out', () => {
  it('sets a secure 30-day cookie and answers with the user only', async () => {
    const t = setup();
    await t.verified();
    const { res } = await t.signIn(' LAN@example.com');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: { id: t.db.user[0]?.id, email: 'lan@example.com', name: 'Lan' } });
    expect(res.cookies[0]).toMatchObject({ name: '__Secure-giotruc.session_token', httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: 30 * 24 * 3600 });
    expect(res.body).not.toContain(String(t.db.session[0]?.token));
  });

  it('get-session answers with the user, never the token; null without a cookie', async () => {
    const t = setup();
    await t.verified();
    const { cookie } = await t.signIn();
    const res = await t.get(AUTH_PATHS.session, cookie);
    expect(res.json()).toEqual({ user: { id: t.db.user[0]?.id, email: 'lan@example.com', name: 'Lan' } });
    expect((await t.get(AUTH_PATHS.session)).json()).toEqual({ user: null });
    expect((await t.get(AUTH_PATHS.session, '__Secure-giotruc.session_token=forged.sig')).json()).toEqual({ user: null });
  });

  it('answers wrong password, unknown address and impossible input alike', async () => {
    const t = setup();
    await t.verified();
    for (const [email, password] of [['lan@example.com', 'wrong-password'], ['nobody@example.com', PASSWORD], ['lan', PASSWORD], ['lan@example.com', 'x'.repeat(129)]] as const) {
      const { res } = await t.signIn(email, password);
      expect([res.statusCode, res.json()], email).toEqual([401, { code: 'auth.invalidCredentials' }]);
    }
  });

  it('refuses an unverified account, but only to someone who knows the password', async () => {
    const t = setup();
    await t.signUp();
    const right = (await t.signIn()).res;
    expect([right.statusCode, right.json()]).toEqual([403, { code: 'auth.unverified' }]);
    expect((await t.signIn('lan@example.com', 'wrong-password')).res.json()).toEqual({ code: 'auth.invalidCredentials' });
    expect(t.mails).toHaveLength(1);
  });

  it('sign-out ends the session on the server and clears the cookie', async () => {
    const t = setup();
    await t.verified();
    const { cookie } = await t.signIn();
    const res = await t.post(AUTH_PATHS.signOut, {}, { cookie });
    expect(res.json()).toEqual({ ok: true });
    expect(res.cookies.find((c) => c.name.endsWith('session_token'))).toMatchObject({ value: '', maxAge: 0 });
    expect(t.db.session).toHaveLength(0);
    expect((await t.get(AUTH_PATHS.session, cookie)).json()).toEqual({ user: null });
  });
});

describe('password reset', () => {
  async function requested(t: ReturnType<typeof setup>, email = 'lan@example.com') {
    const res = await t.post(AUTH_PATHS.requestReset, { email, lang: 'vi' });
    const link = t.linkIn(t.mails.at(-1));
    return { res, link, token: link.split('token=')[1] ?? '' };
  }

  it('answers the same for unknown addresses and mails nobody', async () => {
    const t = setup();
    await t.verified();
    const unknown = await requested(t, 'nobody@example.com');
    expect(t.mails).toHaveLength(0);
    const known = await requested(t);
    expect([unknown.res.statusCode, unknown.res.body]).toEqual([known.res.statusCode, known.res.body]);
    expect(known.link).toMatch(/^https:\/\/localhost:8443\/#\/reset\?token=/);
  });

  it('sets the password, revokes every session, verifies the email and signs in', async () => {
    const t = setup();
    await t.verified();
    const old = (await t.signIn()).cookie;
    const first = await requested(t);
    const second = await requested(t);
    if (t.db.user[0]) t.db.user[0].emailVerified = false;

    const res = await t.post(AUTH_PATHS.resetPassword, { token: second.token, newPassword: 'mat-khau-moi' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ user: { id: t.db.user[0]?.id, email: 'lan@example.com', name: 'Lan' } });
    expect(t.db.user[0]?.emailVerified).toBe(true);
    expect(t.db.session).toHaveLength(1);
    expect((await t.get(AUTH_PATHS.session, old)).json()).toEqual({ user: null });
    expect((await t.get(AUTH_PATHS.session, cookieOf(res))).json()).toMatchObject({ user: { email: 'lan@example.com' } });
    expect((await t.signIn()).res.statusCode).toBe(401);
    expect((await t.signIn('lan@example.com', 'mat-khau-moi')).res.statusCode).toBe(200);

    // Used, and any link mailed before it: both dead.
    for (const { token } of [first, second]) {
      const again = await t.post(AUTH_PATHS.resetPassword, { token, newPassword: 'mat-khau-khac' });
      expect([again.statusCode, again.json(), again.headers['set-cookie']]).toEqual([400, { code: 'auth.linkExpired' }, undefined]);
    }
  });

  it('refuses a short password without using up the link', async () => {
    const t = setup();
    await t.verified();
    const { token } = await requested(t);
    expect((await t.post(AUTH_PATHS.resetPassword, { token, newPassword: 'short' })).json()).toEqual({ code: 'auth.invalidInput' });
    expect((await t.post(AUTH_PATHS.resetPassword, { token, newPassword: 'mat-khau-moi' })).statusCode).toBe(200);
  });
});

describe('profile', () => {
  it('renames the learner; needs a session', async () => {
    const t = setup();
    await t.verified();
    const { cookie } = await t.signIn();
    const res = await t.post(AUTH_PATHS.updateProfile, { name: ' Lan Nguyễn ', email: 'other@example.com' }, { cookie });
    expect(res.json()).toEqual({ ok: true });
    expect(t.db.user[0]).toMatchObject({ name: 'Lan Nguyễn', email: 'lan@example.com' });
    const guest = await t.post(AUTH_PATHS.updateProfile, { name: 'X' });
    expect([guest.statusCode, guest.json()]).toEqual([401, { code: 'auth.required' }]);
  });

  it('changes the password, keeps this session and ends the others', async () => {
    const t = setup();
    await t.verified();
    const [here, elsewhere] = [(await t.signIn()).cookie, (await t.signIn()).cookie];
    const wrong = await t.post(AUTH_PATHS.changePassword, { currentPassword: 'wrong-password', newPassword: 'mat-khau-moi' }, { cookie: here });
    expect([wrong.statusCode, wrong.json()]).toEqual([400, { code: 'auth.wrongPassword' }]);

    const res = await t.post(AUTH_PATHS.changePassword, { currentPassword: PASSWORD, newPassword: 'mat-khau-moi' }, { cookie: here });
    expect([res.statusCode, res.json()]).toEqual([200, { ok: true }]);
    expect((await t.get(AUTH_PATHS.session, cookieOf(res))).json()).toMatchObject({ user: { name: 'Lan' } });
    expect((await t.get(AUTH_PATHS.session, elsewhere)).json()).toEqual({ user: null });
  });
});

describe('protection (AD-22)', () => {
  it.each([undefined, 'https://evil.example', 'null', 'https://localhost:8444'])('refuses a POST from origin %s before anything runs', async (origin) => {
    const t = setup();
    for (const path of [AUTH_PATHS.signUp, AUTH_PATHS.signIn, '/api/v1/anything']) {
      const res = await t.post(path, { name: 'Lan', email: 'lan@example.com', password: PASSWORD }, { origin: origin ?? null });
      expect([res.statusCode, res.json()]).toEqual([403, { code: 'auth.foreignOrigin' }]);
    }
    expect(t.db.user).toHaveLength(0);
  });

  it('limits sign-in per client IP, with Retry-After, and leaves other clients alone', async () => {
    const t = setup();
    await t.verified();
    const { max } = RATE_LIMITS['/sign-in/email'];
    for (let i = 0; i < max; i++) expect((await t.signIn('lan@example.com', 'wrong-password')).res.statusCode).toBe(401);
    const { res } = await t.signIn();
    expect([res.statusCode, res.json()]).toEqual([429, { code: 'auth.rateLimited' }]);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect((await t.signIn('lan@example.com', PASSWORD, { ip: '192.0.2.1' })).res.statusCode).toBe(200);
  });

  it('a client cannot pick its own rate-limit bucket with a header', async () => {
    const t = setup();
    const { max } = RATE_LIMITS['/sign-in/email'];
    let last = 0;
    for (let i = 0; i <= max; i++) {
      // Caddy appends nothing: it replaces X-Forwarded-For. A forged entry left of the real one is ignored too.
      const { res } = await t.signIn('a@example.com', 'wrong-password', {
        ip: `198.51.100.${i}, 192.0.2.2`,
        headers: { 'x-client-ip': `198.51.100.${i}`, 'x-real-ip': `198.51.100.${i}`, 'cf-connecting-ip': `198.51.100.${i}` },
      });
      last = res.statusCode;
    }
    expect(last).toBe(429);
  });

  it('exposes nothing of Better Auth beyond the listed paths', async () => {
    const t = setup();
    for (const path of ['/api/auth/change-email', '/api/auth/delete-user', '/api/auth/sign-in/social', '/api/auth/revoke-sessions']) {
      expect((await t.post(path, {})).statusCode, path).toBe(404);
    }
    for (const path of ['/api/auth/ok', '/api/auth/list-sessions', '/api/auth/error', '/api/auth/reset-password/abc']) {
      expect((await t.get(path)).statusCode, path).toBe(404);
    }
  });

  it('answers malformed JSON with a code', async () => {
    const t = setup();
    const res = await t.app.inject({ method: 'POST', url: AUTH_PATHS.signIn, headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload: '{"email"' });
    expect([res.statusCode, res.json()]).toEqual([400, { code: 'auth.invalidInput' }]);
  });

  it('logs no password, cookie, token, address or mail link', async () => {
    const t = setup();
    await t.signUp();
    const link = t.linkIn(t.mails[0]);
    await t.open(link);
    const { cookie } = await t.signIn();
    await t.get(AUTH_PATHS.session, cookie);
    await t.signIn('lan@example.com', 'wrong-password');
    const logged = t.logs.join('');
    expect(logged).toContain('/api/auth/verify-email');
    for (const secret of [PASSWORD, 'wrong-password', 'lan@example.com', cookie.split('=')[1] ?? '', new URL(link).searchParams.get('token') ?? '']) {
      expect(secret).not.toBe('');
      expect(logged).not.toContain(secret);
    }
  });
});
