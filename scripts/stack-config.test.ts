// @vitest-environment node
/**
 * Story 38 (AD-24): keeps the compose stack honest without Docker.
 * - The Caddyfile sends the same security headers as public/_headers (Cloudflare
 *   Pages), except form-action, which also allows Google sign-in, and the same
 *   cache rules.
 * - compose.yaml pins the images, health-checks db and api, starts api only
 *   after db is healthy, and keeps data in named volumes.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path: string) => readFileSync(resolve(root, path), 'utf8');

/** `_headers` → path → header name (lower case) → value. */
function parsePagesHeaders(text: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = new Map();
      rules.set(line.trim(), current);
      continue;
    }
    const at = line.indexOf(':');
    current!.set(line.slice(0, at).trim().toLowerCase(), line.slice(at + 1).trim());
  }
  return rules;
}

/** CSP → directive → sources. */
function parseCsp(value: string): Map<string, string> {
  return new Map(
    value
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...sources] = d.split(/\s+/);
        return [name, sources.join(' ')] as const;
      }),
  );
}

/** The body of the first `header {` … `}` block: header name (lower case) → value. */
function caddyHeaderBlock(text: string): Map<string, string> {
  const block = /^\theader \{\r?\n([\s\S]*?)^\t\}/m.exec(text);
  if (!block) throw new Error('no header { } block in the Caddyfile');
  const headers = new Map<string, string>();
  for (const line of block[1].split(/\r?\n/)) {
    const m = /^\s*([A-Za-z-]+)\s+"(.*)"\s*$/.exec(line);
    if (m) headers.set(m[1].toLowerCase(), m[2]);
  }
  return headers;
}

/** `@name path a b c` matchers and `header @name Cache-Control "value"` lines → path → Cache-Control. */
function caddyCacheRules(text: string): Map<string, string> {
  const matchers = new Map<string, string[]>();
  for (const m of text.matchAll(/^\s*@(\w+) path (.+)$/gm)) matchers.set(m[1], m[2].trim().split(/\s+/));
  const rules = new Map<string, string>();
  for (const m of text.matchAll(/^\s*header @(\w+) Cache-Control "(.*)"\s*$/gm)) {
    for (const path of matchers.get(m[1]) ?? []) rules.set(path, m[2]);
  }
  return rules;
}

const pages = parsePagesHeaders(read('public/_headers'));
const caddyfile = read('Caddyfile');

describe('Caddyfile matches public/_headers', () => {
  const pagesGlobal = pages.get('/*')!;
  const caddyHeaders = caddyHeaderBlock(caddyfile);

  it('sets every non-CSP security header with the same value', () => {
    const names = [...pagesGlobal.keys()].filter((name) => name !== 'content-security-policy');
    expect(names.length).toBeGreaterThanOrEqual(3);
    for (const name of names) expect(caddyHeaders.get(name), name).toBe(pagesGlobal.get(name));
  });

  it('sets the same CSP except form-action, which also allows Google sign-in (AD-24)', () => {
    const pagesCsp = parseCsp(pagesGlobal.get('content-security-policy')!);
    const caddyCsp = parseCsp(caddyHeaders.get('content-security-policy')!);
    expect(caddyCsp.get('form-action')).toBe("'self' https://accounts.google.com");
    pagesCsp.delete('form-action');
    caddyCsp.delete('form-action');
    expect(Object.fromEntries(caddyCsp)).toEqual(Object.fromEntries(pagesCsp));
    // The spine's non-negotiables, whatever _headers says.
    expect(caddyCsp.get('script-src')?.split(' ')).toContain("'self'");
    expect(caddyCsp.get('object-src')).toBe("'none'");
    expect(caddyCsp.get('frame-ancestors')).toBe("'none'");
  });

  it('sends no HSTS (production is not defined yet)', () => {
    expect(caddyfile).not.toMatch(/Strict-Transport-Security/i);
  });

  it('applies the same Cache-Control rules', () => {
    const pagesCache = new Map(
      [...pages].filter(([, headers]) => headers.has('cache-control')).map(([path, headers]) => [path, headers.get('cache-control')!]),
    );
    expect(pagesCache.size).toBeGreaterThanOrEqual(5);
    expect(Object.fromEntries(caddyCacheRules(caddyfile))).toEqual(Object.fromEntries(pagesCache));
  });

  it('serves /assets/* without the SPA fallback, so a missing asset is a 404, not an immutable index.html', () => {
    const assets = /handle \/assets\/\* \{([\s\S]*?)\n\t\}/.exec(caddyfile);
    expect(assets, 'handle /assets/* block').not.toBeNull();
    expect(assets![1]).toMatch(/file_server/);
    expect(assets![1]).not.toMatch(/try_files/);
  });

  it('proxies /api to the api service and serves the built app', () => {
    expect(caddyfile).toMatch(/handle \/api\/\* \{\s*reverse_proxy \{\$API_UPSTREAM:api:3000\}/);
    expect(caddyfile).toMatch(/root \* \/srv/);
    expect(caddyfile).toMatch(/^\s*local_certs$/m);
  });
});

type Service = {
  image?: string;
  build?: { context: string; dockerfile: string };
  ports?: string[];
  volumes?: string[];
  environment?: Record<string, string>;
  healthcheck?: { test: string[] };
  depends_on?: Record<string, { condition: string }>;
  restart?: string;
};

describe('compose.yaml', () => {
  const compose = parse(read('compose.yaml')) as { services: Record<string, Service>; volumes: Record<string, unknown> };
  const { web, api, db, mail } = compose.services;

  it('runs web, api, db and mail', () => {
    expect(Object.keys(compose.services).sort()).toEqual(['api', 'db', 'mail', 'web']);
  });

  it('pins the images from the spine tech table', () => {
    expect(db.image).toBe('postgres:18.7-alpine');
    expect(mail.image).toBe('axllent/mailpit:v1.35');
    expect(web.build?.dockerfile).toBe('Dockerfile');
    expect(api.build?.dockerfile).toBe('server/Dockerfile');
    expect(read('Dockerfile')).toMatch(/^FROM caddy:2\.11$/m);
    expect(read('Dockerfile')).toMatch(/^FROM node:24-alpine AS build$/m);
    expect(read('server/Dockerfile').match(/^FROM node:24-alpine/gm)).toHaveLength(2);
  });

  it('health-checks db and api, and starts api only after db is healthy', () => {
    // Over TCP, so the image's socket-only first-init server does not count as ready.
    expect(db.healthcheck?.test.join(' ')).toContain('pg_isready -h 127.0.0.1');
    expect(api.healthcheck?.test.join(' ')).toContain('/api/v1/health');
    expect(api.depends_on?.db).toEqual({ condition: 'service_healthy' });
    // A failed start retries rather than leaving web waiting on an exited api.
    expect(api.restart).toBe('on-failure');
  });

  it('keeps Postgres data and the Caddy CA in named volumes', () => {
    expect(db.volumes).toContain('db_data:/var/lib/postgresql');
    expect(web.volumes).toContain('caddy_data:/data');
    expect(Object.keys(compose.volumes)).toEqual(expect.arrayContaining(['db_data', 'caddy_data']));
  });

  it('publishes HTTPS on 8443 (not port 80) and the API and Mailpit on 127.0.0.1 only', () => {
    expect(web.ports).toEqual(['${WEB_HTTPS_PORT:-8443}:443']);
    expect(api.ports).toEqual(['127.0.0.1:${API_PORT:-3000}:3000']);
    expect(mail.ports).toEqual(['127.0.0.1:${MAILPIT_UI_PORT:-8025}:8025']);
    expect(db.ports).toBeUndefined();
  });

  it('gives the api every required variable, with dev defaults', () => {
    expect(api.environment?.PUBLIC_ORIGIN).toBe('${PUBLIC_ORIGIN:-https://localhost:${WEB_HTTPS_PORT:-8443}}');
    expect(api.environment?.DATABASE_URL).toMatch(/^\$\{DATABASE_URL:-postgres:\/\/.*@db:5432\//);
    expect(api.environment?.SEED_DEV_DATA).toBe('${SEED_DEV_DATA:-true}');
    expect(api.environment?.AUTH_SECRET).toMatch(/^\$\{AUTH_SECRET:-dev-only-.{23,}\}$/);
    expect(api.environment?.SMTP_URL).toBe('${SMTP_URL:-smtp://mail:1025}');
    expect(api.environment?.MAIL_FROM).toMatch(/^\$\{MAIL_FROM:-.+@.+\}$/);
  });

  it('documents every api and compose variable in .env.example', () => {
    const example = read('.env.example');
    // Set (`NAME=`) or documented but commented out because compose derives it (`# NAME=`).
    const documented = new Set([...example.matchAll(/^(?:# )?([A-Z_]+)=/gm)].map((m) => m[1]));
    const used = new Set([
      ...[...read('compose.yaml').matchAll(/\$\{([A-Z_]+)/g)].map((m) => m[1]),
      ...[...read('server/src/config.ts').matchAll(/'([A-Z][A-Z_]+)'/g)].map((m) => m[1]),
    ]);
    for (const name of used) expect(documented.has(name), name).toBe(true);
  });
});
