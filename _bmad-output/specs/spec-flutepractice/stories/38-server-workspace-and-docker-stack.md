---
title: 'Server workspace and Docker stack'
type: 'chore'
created: '2026-12-18'
status: 'done'
baseline_commit: '7fcabb1cade0f2a5d98cab7f9fa957d0a2afa2cd'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every online story (39–49) needs an API, a database and one origin for app and API. Today the repo is a browser-only PWA with no server, no containers, and a service worker that answers every navigation, `/api/*` included, with the app shell (CAP-21, spine AD-23, AD-24).

**Approach:** Add a `server/` npm workspace: Fastify on Node 24, Drizzle on Postgres, migrations applied before listening, and `GET /api/v1/health`. Add `compose.yaml` with `web` (Caddy: built app, `/api` proxy, local HTTPS, security headers), `api`, `db` (`postgres:18.7-alpine`) and `mail` (Mailpit), so `docker compose up` from a clean clone starts everything. Deny `/api/` in the service worker's navigate fallback and commit `.env.example`. No user-facing feature.

## Boundaries & Constraints

**Always:**
- Pinned versions from the spine's tech table: fastify 5.12.10, drizzle-orm 0.45.4, drizzle-kit 0.31.11, pg 8.23.1, esbuild 0.28.2, images `caddy:2.11`, `postgres:18.7-alpine`, `axllent/mailpit:v1.35`, `node:24-alpine`. Exact pins (`.npmrc save-exact`).
- `server/` imports only `src/core` from the web tree; `src/**` never imports `server/`. Both rules are enforced by lint and proven in `scripts/lint-rules.test.ts`.
- Server layout `server/src/{routes,services,db}` and `main.ts`. Routes never touch the DB: the health route calls a service, and the service calls a `db/` query.
- `server/` type-checks with `tsc --noEmit` (bundler resolution, `types: ["node"]`, includes `../src/core`) and bundles with esbuild to `server/dist/main.js`. The api image runs that file with no `node_modules`.
- Migrations: drizzle-kit, committed under `server/drizzle/`, forward-only, applied by `main.ts` before `listen`. A failed migration exits non-zero, so compose shows the api as unhealthy.
- Config comes only from the environment (`PUBLIC_ORIGIN`, `DATABASE_URL`, `PORT`, `LOG_LEVEL`, …). A missing required variable exits at start and names the variable. Compose supplies dev defaults, so no `.env` is needed; `.env.example` documents every variable. No secret lives in an image.
- Every `/api` response has `Cache-Control: no-store`. Only the JSON body parser is registered, with a 64 KB body limit (AD-22). Fastify logs JSON and redacts the `cookie` and `authorization` headers.
- Caddy sets the same CSP, `X-Content-Type-Options`, `Referrer-Policy` and `Permissions-Policy` as `public/_headers`, except `form-action 'self' https://accounts.google.com` (AD-24). It applies the same cache rules (`no-cache` for `/`, `index.html`, `sw.js` and the manifest; `/assets/*` immutable). A unit test keeps the Caddyfile and `_headers` in step.
- `db` and `api` have health checks, and `api` starts only after `db` is healthy. Postgres data lives in a named volume at `/var/lib/postgresql`, and Caddy's local CA lives in a named volume.
- Workbox `navigateFallbackDenylist: [/^\/api\//]`. A Playwright test with the service worker active shows a `/api/…` navigation is not served by the worker, while another path is.
- `npm run dev` proxies `/api` to the compose API (published on `127.0.0.1` only).

**Never:**
- No auth, users, CSRF hook, rate limits, `core/api` endpoints beyond health, or `adapters/remote` (stories 40 and 42). No CI changes (story 39). No HSTS: production is not defined until CD exists.
- No change to app behaviour, `public/_headers` or the Cloudflare Pages build.
- No secrets or real credentials committed. The dev defaults are labelled dev-only.

**Decisions (human, 2026-12-18, "do your best" → the recommended options):**
- Dev seed: mechanism only. `server/src/db/seed.ts` runs after migrations when `SEED_DEV_DATA=true` (compose sets it; the image default is off), is idempotent, and seeds nothing yet. Story 40 adds a verified dev account and story 42 sample songs. The baseline migration creates no tables.
- Local URL: `https://localhost:8443` (host port `WEB_HTTPS_PORT`, default 8443, with a matching `PUBLIC_ORIGIN`). Port 80 is not published.
- The spec stays whole despite exceeding 1600 tokens.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Clean clone | `docker compose up`, no `.env` | db healthy → api migrates and listens → app loads at the local HTTPS URL; Mailpit UI reachable | — |
| Health | `GET /api/v1/health`, db up | 200 `{ status: 'ok' }`, `no-store` | — |
| DB down | health while `SELECT 1` fails | 503 `{ code: 'db.unavailable' }`, `no-store` | logged at warn |
| Missing env | api started without `DATABASE_URL` | exits 1, log names `DATABASE_URL` | — |
| Restart | `docker compose up` again | already-applied migrations are skipped; data kept | — |
| SW + `/api` | SW controls the page, navigate to `/api/v1/health` | the response is not from the SW | — |
| Wrong body | `POST` with `text/plain` to any `/api` path | 415 | — |

</frozen-after-approval>

## Code Map

- `package.json` -- add `"workspaces": ["server"]` and the scripts `server:check` (`npm -w server run check`) and `stack` (`docker compose up --build`). Keep `check` unchanged; story 39 wires CI. Run `npm install` to update the lockfile.
- `vite.config.ts` -- workbox options at `workbox: {…}` (add `navigateFallbackDenylist`), and `server: { host: true }` (add `proxy: { '/api': process.env.API_PROXY_TARGET ?? 'http://localhost:3000' }`).
- `public/_headers` -- the CSP and headers source of truth for Pages. Read it in the parity test; do not edit it.
- `eslint.config.js` -- add a `server/**` block: `no-restricted-imports` patterns for `**/src/{app,adapters,features,ui,content}/**` and for React, Dexie and the other browser packages. In the `src/**` block, forbid `**/server/**`. Add `server/dist` and `server/drizzle` to `ignores`.
- `scripts/lint-rules.test.ts` -- `lint(relPath, code)` helper. Add these cases: server→`src/app` fails, server→`src/core` passes, and `src/app`→server fails.
- `src/core/api/health.ts` (new) -- `HEALTH_PATH = '/api/v1/health'` and `HealthResponse`. This starts `core/api` (AD-22).
- `src/core/errors.ts` -- `ERROR_CODES`. Add `db.unavailable` with vi/en catalog entries, which the catalog test requires.
- `server/` (new) -- `package.json` (`type: module`; scripts `typecheck`, `test`, `build` (esbuild, `--platform=node --format=esm`, a `createRequire` banner, `--external:pg-native`), `start`, `db:generate`, and `check`), `tsconfig.json`, `vitest.config.ts` (node env), `drizzle.config.ts`, `drizzle/` (a baseline migration from `drizzle-kit generate --custom`), `src/config.ts`, `src/app.ts` (`buildApp(deps)`, which `inject` can test), `src/main.ts`, `src/routes/health.ts`, `src/services/health.ts`, `src/db/{client,schema,migrate,seed}.ts`, and `Dockerfile` (multi-stage, root build context, runs as `USER node`).
- `Dockerfile` (root, new) -- runs `npm ci` and `npm run build` on Node, then copies `dist` and `Caddyfile` into `caddy:2.11`.
- `Caddyfile`, `compose.yaml`, `.dockerignore`, `.env.example` (new) -- see the Boundaries section. `.gitignore` already allows `.env.example`.
- `README.md` -- add a "Full stack (Docker)" section: one command, the URL, accepting Caddy's local certificate, Mailpit at `http://localhost:8025`, `npm run dev` with the compose API, and the env variables.
- `e2e/sw-api-denylist.spec.ts` (new) -- the global config sets `serviceWorkers: 'block'`; this spec uses `test.use({ serviceWorkers: 'allow' })` and waits for `navigator.serviceWorker.controller`. Registration is `app/pwa/register.ts` (`immediate: true`).
- Docker is not installed on the dev machine. Compose and image builds can only be checked at the human checkpoint.

## Tasks & Acceptance

**Execution:**
- [x] `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`, root `package.json` + lockfile -- create the workspace -- AD-24 server build.
- [x] `src/core/api/health.ts`, `src/core/errors.ts`, i18n catalogs -- the health contract and `db.unavailable` -- AD-22.
- [x] `server/src/{config,app,main}.ts`, `routes/health.ts`, `services/health.ts`, `db/*` -- env config, the Fastify app (no-store, JSON-only, body limit, redaction), migrate-then-listen, the seed hook, and graceful `SIGTERM` -- AD-22, AD-23.
- [x] `server/drizzle.config.ts`, `server/drizzle/` -- the baseline migration and journal -- AD-23.
- [x] `server/src/**/*.test.ts` -- config parsing, health 200/503 through `inject` with a fake ping, no-store, 415 on `text/plain`, a 64 KB+ body gets 413, and migrate-before-listen ordering with fakes -- matrix rows.
- [x] `Dockerfile`, `server/Dockerfile`, `Caddyfile`, `compose.yaml`, `.dockerignore`, `.env.example` -- the stack -- CAP-21, AD-24.
- [x] `scripts/stack-config.test.ts` (new) -- the Caddyfile CSP and headers equal `_headers` (apart from form-action), plus the cache rules; compose pins the images, has the health checks, `depends_on: service_healthy` and the named volumes -- AD-24.
- [x] `vite.config.ts`, `e2e/sw-api-denylist.spec.ts` -- the denylist, its Playwright test and the dev proxy -- AD-24.
- [x] `eslint.config.js`, `scripts/lint-rules.test.ts` -- the server↔web boundary -- spine layer table.
- [x] `README.md` -- full-stack instructions.

**Acceptance Criteria:**
- Given the repo, when `npm run check`, `npm run server:check` and `npm run e2e` run, then all pass, and `server/dist/main.js` exists.
- Given a clean machine with only Docker, when the human runs `docker compose up`, then the app loads over local HTTPS, `/api/v1/health` answers `ok` through Caddy, and the response headers include the CSP (human checkpoint).

## Implementation Notes

- Added `server/src/start.ts` (not in the Code Map): the config → pool → migrate → seed → app → listen order with every dependency injected, so `start.test.ts` proves the ordering without Postgres. `main.ts` only wires the real pieces, exits 1 on failure and closes on SIGTERM/SIGINT.
- Added `src/core/api/errors.ts` (`ApiErrorBody`). An `onRequest` hook rejects non-JSON (415) and over-64 KB (413) bodies on every path before routing; the JSON parser stays the backstop for chunked bodies. Those 413, 415 and 404 bodies use Fastify's default shape, not `{ code }`. Story 42's error mapping should settle that.
- The web image deletes `dist/_headers`, because Caddy sets the headers. The api image installs only the server workspace and ships `dist/` + `drizzle/` with no `node_modules`.
- The lockfile is purely additive: no existing package path changed version. The Alpine musl bindings for rolldown, lightningcss and esbuild are present.
- Matrix coverage: Health, DB down, Missing env, SW + `/api` and Wrong body are covered by unit and e2e tests that ran. Clean clone and Restart need Docker (not installed here). The implementer checked the bundle against a throwaway PGlite socket server: migrations applied, health 200, and a second start left one `__drizzle_migrations` row. That check is not committed. The human checkpoint and story 39's integration job cover these rows.
- Known noise: `vite preview` reuses the dev proxy, so the denylist e2e logs a harmless `ECONNREFUSED` for `/api`.
- The Caddyfile is checked by the parity test only, not by `caddy adapt`.

## Review Triage Log

Pass 1 (blind hunter B, edge-case hunter E, verification gap G):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| B2/E7/E21 | `pg_isready` over the unix socket passes during the image's first-init temp server (no TCP); api connect fails, no restart policy → stack never comes up on a clean clone | high | known postgres-image init behaviour; `compose.yaml` api has no `restart` → patch (TCP probe + `restart: on-failure`) |
| E1 | Missing `/assets/*` falls back to index.html with immutable caching | medium | header matchers use the original path; `try_files` rewrites to the shell → patch |
| E4/E5/E23 | `PUBLIC_ORIGIN` string equality rejects `https://localhost:443` (compose-derived) and uppercase hosts | medium | `url.origin` drops the default port → patch |
| B1/E6 | `.env.example` copied to `.env` freezes derived vars; HOST/PORT/API_PROXY_TARGET there are ignored; password only on first init / must be URL-safe | medium | compose interpolation + vite reads `process.env` → patch (doc) |
| B6/E18 | `**/server` import ban matches `react-dom/server` | low | minimatch on the specifier → patch |
| B6b | server denylist lets `src/test-fixtures`, `App.tsx` through | low | list names five folders → patch (allowlist) |
| B6c/G-other | api image omits root deps, so a core module importing a root-only package breaks only the image | medium | `--include-workspace-root=false` → patch |
| E17 | `SEED_DEV_DATA=TRUE` exits the api | low | exact-case compare; direct correction → patch |
| E9 | `API_PROXY_TARGET=''` keeps the empty string | low | `??` → patch |
| B8 | `ApiErrorBody` comment claims all non-2xx bodies are `{code}` | low | 404/413/415 use Fastify defaults → patch comment; mapping deferred (story 42) |
| G3 | `start` use of host/port/log level unasserted | medium | pre-verified → patch |
| G4 | No lint test for server→`src/content` | medium | pre-verified → patch |
| G1/B12a | `server:check` not in CI | medium | pre-verified; spec forbids CI changes → defer (story 39) |
| G2/B12b | `main.ts`/bundle never run by a test | medium | pre-verified → defer (story 39 integration) |
| B3/E8 | `trustProxy: true` trusts any X-Forwarded-For | medium | nothing reads `request.ip` yet → defer (story 40) |
| B4 | Dev traffic via Vite carries the dev Origin, not `PUBLIC_ORIGIN`; `vite --host` exposes the proxy on the LAN | medium | relevant once story 40's CSRF hook lands → defer (story 40) |
| G5 | Vite `/api` proxy unverified | low | dev-only; fix adds a config test for one line → rejected |
| E2 | SPA deep-link shell lacks `no-cache` | low | hash routing: deep paths are rare; fix needs new matchers → rejected |
| E3/B9/E22 | bare `/api` not proxied / not SW-denied; Caddy 502 lacks no-store | low | no route lives at bare `/api`; browsers don't heuristically cache 502 → rejected |
| E10 | Empty text/plain POST skips the 415 | low | no body, nothing parsed → rejected |
| E11 | listen failure leaves Fastify unclosed | low | process exits 1 right after → rejected |
| E12 | cyclic `cause` recursion in `describe` | low | not reachable from pg/drizzle errors → rejected |
| E13/E14/B12c | SIGTERM during migrate; no shutdown deadline | low | Docker SIGKILLs after 10 s; transaction rolls back → rejected |
| E15/B7b | idle pool errors swallowed silently | low | next query reports; fix adds a logger param → rejected |
| E16/B7a | ping has no timeout | low | compose healthcheck times out at 3 s → unhealthy, as wanted → rejected |
| E19 | PORT `3e3`/`0` accepted | low | unlikely; tests rely on `0` → rejected |
| E20 | concurrent migrations | low | one api instance in compose → rejected |
| B10 | denylist e2e passes without a server | false | the claim under test is `fromServiceWorker()`; the control path proves the SW is active |
| B11 | spec `in-review` vs sprint `in-progress` | false | sprint status is synced at the present step |
| B13 | compose healthcheck duplicates the image's | low | both use port 3000, fixed by compose → rejected |
| B14 | no SMTP variable | low | the Mailer port is story 40's → rejected |
| G-other | Dockerfile HEALTHCHECK path literal | low | → rejected |

## Design Notes

`buildApp({ pingDb, logger })` returns the Fastify instance without listening, so unit tests use `app.inject` and no Postgres. `main.ts` is the only file that connects: `loadConfig(process.env)` → `pg.Pool` → `migrate(db, { migrationsFolder })` → `seed` (if enabled) → `buildApp` → `listen`. `migrationsFolder` is `fileURLToPath(new URL('../drizzle', import.meta.url))`, which resolves the same way from `src/` and `dist/`.

## Verification

**Commands:**
- `npm run check` -- expected: pass (typecheck, lint incl. the new boundary cases, unit, build, bundle check)
- `npm run server:check` -- expected: typecheck, server unit tests and the esbuild bundle all pass
- `npm run e2e` -- expected: all specs pass, including `sw-api-denylist`

**Manual checks:**
- Human checkpoint: `docker compose up` on a clean Docker-only machine; the app loads over local HTTPS.
