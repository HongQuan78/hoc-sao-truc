import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH_PATH } from '../../src/core/api/health';
import { BODY_LIMIT_BYTES, buildApp } from './app';
import type { Auth } from './auth';

const ORIGIN = 'https://localhost:8443';
/** Accounts have their own tests (routes/auth.test.ts). */
const noAuth = (): Auth => ({ call: () => Promise.reject(new Error('not used')), close: async () => {} });

const apps: ReturnType<typeof buildApp>[] = [];

function makeApp(pingDb: () => Promise<void> = async () => {}) {
  const app = buildApp({ publicOrigin: ORIGIN, createAuth: noAuth, pingDb, logger: false });
  apps.push(app);
  return app;
}

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

describe('GET /api/v1/health', () => {
  it('answers 200 { status: ok } with no-store when the database answers', async () => {
    const pingDb = vi.fn(async () => {});
    const res = await makeApp(pingDb).inject({ method: 'GET', url: HEALTH_PATH });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(pingDb).toHaveBeenCalledOnce();
  });

  it('answers 503 { code: db.unavailable } with no-store when the ping fails', async () => {
    const res = await makeApp(async () => {
      throw new Error('ECONNREFUSED');
    }).inject({ method: 'GET', url: HEALTH_PATH });
    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({ code: 'db.unavailable' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('logs a failed ping at warn', async () => {
    const app = makeApp(async () => {
      throw new Error('ECONNREFUSED');
    });
    const warn = vi.spyOn(app.log, 'warn');
    await app.inject({ method: 'GET', url: HEALTH_PATH });
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('API conventions (AD-22)', () => {
  it('sends no-store on a 404 too', async () => {
    const res = await makeApp().inject({ method: 'GET', url: '/api/v1/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it.each(['/api/v1/health', '/api/v1/anything'])('answers 415 to a text/plain POST to %s', async (url) => {
    const res = await makeApp().inject({ method: 'POST', url, headers: { origin: ORIGIN, 'content-type': 'text/plain' }, payload: 'hello' });
    expect(res.statusCode).toBe(415);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('answers 413 to a JSON body over 64 KB', async () => {
    const payload = JSON.stringify({ pad: 'x'.repeat(BODY_LIMIT_BYTES) });
    const res = await makeApp().inject({ method: 'POST', url: '/api/v1/anything', headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload });
    expect(res.statusCode).toBe(413);
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'] as const)('refuses a %s without our Origin, before the body checks', async (method) => {
    for (const headers of [{}, { origin: 'https://evil.example' }, { origin: 'https://evil.example', 'content-type': 'text/plain' }]) {
      const res = await makeApp().inject({ method, url: '/api/v1/anything', headers, payload: 'x' });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ code: 'auth.foreignOrigin' });
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('believes X-Forwarded-For from a private proxy only', async () => {
    const app = makeApp();
    app.get('/ip', async (request) => ({ ip: request.ip }));
    const from = async (remoteAddress: string, forwarded: string) =>
      (await app.inject({ method: 'GET', url: '/ip', remoteAddress, headers: { 'x-forwarded-for': forwarded } })).json<{ ip: string }>().ip;
    expect(await from('172.18.0.4', '203.0.113.5')).toBe('203.0.113.5');
    expect(await from('198.51.100.9', '203.0.113.5')).toBe('198.51.100.9');
    expect(await from('172.18.0.4', '1.2.3.4, 203.0.113.5')).toBe('203.0.113.5');
  });

  describe('on a route that takes a body', () => {
    function appWithEcho() {
      const app = makeApp();
      app.post('/api/v1/echo', async (request) => request.body);
      return app;
    }

    it('parses JSON', async () => {
      const res = await appWithEcho().inject({ method: 'POST', url: '/api/v1/echo', headers: { origin: ORIGIN }, payload: { a: 1 } });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ a: 1 });
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('accepts JSON with a charset parameter', async () => {
      const res = await appWithEcho().inject({
        method: 'POST',
        url: '/api/v1/echo',
        headers: { origin: ORIGIN, 'content-type': 'application/json; charset=utf-8' },
        payload: '{"a":1}',
      });
      expect(res.statusCode).toBe(200);
    });

    it.each(['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])('answers 415 to %s', async (type) => {
      const res = await appWithEcho().inject({ method: 'POST', url: '/api/v1/echo', headers: { origin: ORIGIN, 'content-type': type }, payload: 'a=1' });
      expect(res.statusCode).toBe(415);
    });

    it('answers 413 to a body over 64 KB', async () => {
      const payload = JSON.stringify({ pad: 'x'.repeat(BODY_LIMIT_BYTES) });
      const res = await appWithEcho().inject({ method: 'POST', url: '/api/v1/echo', headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload });
      expect(res.statusCode).toBe(413);
    });

    it('accepts a body just under 64 KB', async () => {
      const payload = JSON.stringify({ pad: 'x'.repeat(BODY_LIMIT_BYTES - 20) });
      const res = await appWithEcho().inject({ method: 'POST', url: '/api/v1/echo', headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload });
      expect(res.statusCode).toBe(200);
    });
  });
});

describe('logging', () => {
  function appWithLogs() {
    const lines: string[] = [];
    const app = buildApp({ publicOrigin: ORIGIN, createAuth: noAuth, pingDb: async () => {}, logger: { level: 'info', stream: { write: (line) => lines.push(line) } } });
    apps.push(app);
    return { app, lines };
  }

  it('logs JSON lines', async () => {
    const { app, lines } = appWithLogs();
    await app.inject({ method: 'GET', url: HEALTH_PATH });
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(() => JSON.parse(line)).not.toThrow();
  });

  it('redacts the cookie and authorization headers', async () => {
    const { app, lines } = appWithLogs();
    const headers = { cookie: 'session=secret-cookie', authorization: 'Bearer secret-token', accept: '*/*' };
    await app.inject({ method: 'GET', url: HEALTH_PATH, headers });
    app.log.info({ headers }, 'with headers');
    const logged = lines.join('');
    expect(logged).toContain('with headers');
    expect(logged).toContain('[redacted]');
    expect(logged).not.toMatch(/secret-cookie|secret-token/);
  });
});
