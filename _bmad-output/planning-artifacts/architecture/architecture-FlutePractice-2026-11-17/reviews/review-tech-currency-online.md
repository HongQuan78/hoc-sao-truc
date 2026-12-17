---
review: tech-currency-online
target: ../ARCHITECTURE-SPINE.md
date: 2026-12-17
lens: Are the committed online-phase versions and integrations current and verified, and do they work together as described?
verdict: Versions are current. 4 integration claims fail against the real tools (High). No Critical.
---

# Review: tech currency of the online-phase stack

## Method

- `npm view <pkg> version | dist-tags | peerDependencies` run on 2026-12-17 from the repo root.
- Docker Hub tag API for `postgres`, `caddy`, `node` and `axllent/mailpit`.
- Better Auth docs: Fastify integration, security reference, rate limit, telemetry.
- Searches on the TypeScript 6.0 defaults and the Postgres 18 image layout.
- OSMD CHANGELOG (3.0.0).
- The repo itself: `tsconfig.*.json`, the import style in `src/core`, the `VitePWA` config in `vite.config.ts`.

## Confirmed (no action)

| Item | Spine | Registry today | Notes |
| --- | --- | --- | --- |
| fastify | 5.12.10 | 5.12.10 latest | OK |
| better-auth | 1.7.30 | 1.7.30 latest (1.8.0-beta.13 in beta) | Peers: `drizzle-orm ^0.45.2 \|\| >=1.0.0-rc.1`, `drizzle-kit >=0.31.4`, `pg ^8`. All are met. |
| drizzle-orm | 0.45.4 | 0.45.4 latest (1.0.0-rc.6 on rc) | Peer `pg >=8`. OK |
| drizzle-kit | 0.31.11 | 0.31.11 latest | OK |
| pg | 8.23.1 | 8.23.1 latest | OK |
| typescript | 6.0.3 | latest is **7.0.2** | Holding at 6.0.3 is correct: typescript-eslint 8.76.0 still has the peer `typescript >=4.8.4 <6.1.0`. |
| vite-plugin-pwa | 2.0.0 | 2.0.0 | Peer `vite ^8` is met. |
| postgres image | 18.7 | `18.7`, `18.7-alpine` exist | OK, but see H4 |
| caddy image | 2.11 | `2.11.9` exists | OK, but see M4 |
| Better Auth features | email+password, `requireEmailVerification`, reset flow, Google provider, Drizzle adapter (`provider: 'pg'`), cookie httpOnly + SameSite=Lax + Secure on an HTTPS baseURL, in-memory rate-limit store | All exist as described. |
| Better Auth Google callback path | `/api/auth/callback/google` | Matches Better Auth's default `basePath` + `/callback/:provider`. |

## High

### H1: The server build cannot compile or run `src/core` as it is written today

- **Evidence:** `src/core` uses extensionless relative imports (`from '../schemas'`, `from './topics'`). It is type-checked under `tsconfig.app.json` with `moduleResolution: bundler`, `allowImportingTsExtensions` and `noEmit`.
  - Node ESM, which the server needs, cannot resolve extensionless imports. Neither can Node 24's built-in type stripping. So a `tsc` emit of core for the server produces code that fails at runtime with `ERR_MODULE_NOT_FOUND`.
  - TypeScript 6.0 changed the default `rootDir` to the folder that holds the tsconfig. A `server/tsconfig.json` that pulls in `../src/core/**` therefore fails with TS6059 ("file is not under rootDir"). If you widen `rootDir` instead, the output becomes `dist/server/src/...` plus `dist/src/core/...`.
  - TypeScript 6.0 also defaults `types` to `[]`. The server config must list `"node"` itself.
- **Spine gap:** it says "compiled server" (AD-24) and "server imports src/core only" (AD-1), but never says how core gets into the server build.
- **Fix:** add one line to AD-24 and the Repo & CI convention:
  - `server` is type-checked with `tsc --noEmit`, using `moduleResolution: bundler`, `types: ["node"]`, and `include: ["src", "../src/core"]`.
  - It is built with **esbuild/tsdown** into one ESM bundle, `server/dist/main.js`, with `--platform=node --packages=external`.
  - The api image runs `node dist/main.js`.
  - This leaves the existing core import style unchanged.
- **Alternative:** move core to explicit `.ts` imports and use `rewriteRelativeImportExtensions`. This touches every core file.

### H2: Better Auth's origin check does not protect `/api/v1` writes

- **Evidence:** the Better Auth security reference says origin and CSRF checks run only for requests that reach `auth.handler`. Your own routes must validate `Origin` themselves, and the docs give an `isTrustedOrigin` example. AD-22 says `/api/v1` writes "pass Better Auth's origin check", but nothing performs that check.
- **Second gap:** Fastify's default content parsers accept `text/plain` as well as JSON. A CORS-simple `text/plain` POST is therefore parsed, not rejected.
- **Fix:** amend AD-22 to say:
  - A Fastify `onRequest` hook on `/api/v1/*` rejects any non-GET request whose `Origin` is not in the same `trustedOrigins` list Better Auth uses (`auth.origin.forbidden`).
  - Only the `application/json` parser is registered; anything else gets 415.
  - Add an integration test that sends a cross-origin POST with a valid session cookie.

### H3: The service-worker navigation fallback will break Google sign-in, email verification and password-reset links

- **Evidence:** `vite.config.ts` sets `navigateFallback: '/index.html'` with no denylist.
  - Workbox's NavigationRoute answers every top-level navigation from the precache.
  - The Google return (`/api/auth/callback/google`), the verification link (`/api/auth/verify-email?token=…`) and the reset link are all top-level navigations, so they would get `index.html` and never reach the API.
  - AD-10's "`/api/*` is NetworkOnly" refers to runtimeCaching. That does not cover navigations, which the fallback serves first.
- **Fix:**
  - Add to AD-10: `workbox.navigateFallbackDenylist: [/^\/api\//]`. A runtimeCaching NetworkOnly rule for `/^\/api\//` is optional.
  - Add a Playwright test: with the SW active, navigate to `/api/auth/verify-email?...` and expect a server response, not the app shell.

### H4: The Postgres 18 image changed its data path

- **Evidence:** from 18, the official image sets `PGDATA=/var/lib/postgresql/18/docker` and `VOLUME /var/lib/postgresql`. The usual `db-data:/var/lib/postgresql/data` mount fails at start or puts data in the wrong place (docker-library/postgres #1259, #1370).
- **Fix:**
  - AD-24: mount the named volume at `/var/lib/postgresql`.
  - Stack table: pin `postgres:18.7-alpine` (or `18.7`), not `postgres:18`.
  - Use the same tag for the CI `integration` service.

## Medium

- **M1, OSMD 3.0.0 is out (2026-11-21) and the spine still pins 2.3.1 without saying why.**
  - 3.0.0 has breaking changes. Among them: it no longer patches `Array.prototype`, no longer installs `vexflow` or `loglevel`, makes `TransposeCalculator` per-instance, and `load()` now rejects with reasons.
  - It also fixes ties and cursor `CurrentArea`, both relevant to AD-13.
  - Fix: either record "hold at 2.3.1 until a dedicated upgrade story" with the reason, or schedule the 3.0 upgrade before the editor stories.
- **M2, "OSMD re-renders after each operation fast enough" is asserted, not measured.**
  - OSMD has no partial re-layout. Every edit means a full `load(xml)` + `render()`; `renderNext` only paces the first paint. No public benchmark exists.
  - Fix:
    - Add a spike or acceptance budget to AD-19, for example: a 64-bar single-voice score re-renders in ≤ 150 ms on a mid-range phone, measured in CI with Playwright traces.
    - Keep the debounce, and show the selection immediately with an overlay.
    - Fallback: render only the edited system or page range.
- **M3, Node 24 is now Maintenance LTS.**
  - Node 26 became Active LTS in October 2026; `node:26.15-alpine` exists.
  - Fix: either move to Node 26, or state "24 (maintenance LTS, EOL Apr 2028)" and pin `node:24.24-alpine` in the api Dockerfile. `package.json` engines are `>=24 <25` today.
- **M4, Caddy tag and local HTTPS.**
  - The Stack row says image `caddy:2` with version 2.11. Pin `caddy:2.11` (2.11.9) instead.
  - Caddy's `tls internal` CA lives inside the container, so the host browser, LAN phones and Playwright will not trust it.
  - Fix: state the approach. Either mount `/data` and export `pki/authorities/local/root.crt` for manual trust, plus `ignoreHTTPSErrors` in Playwright, or serve plain `http://localhost`, which is already a secure context for the mic.
- **M5, Mailpit is unpinned** ("latest stable at story time"). Pin `axllent/mailpit:v1.35` (currently v1.35.1) like every other image.
- **M6, auth rate limiting is off by default outside production.**
  - Better Auth enables it only when `NODE_ENV=production`, and reads the client IP from `X-Forwarded-For`, which clients can spoof.
  - Fix:
    - Set `rateLimit: { enabled: true }` explicitly so integration tests exercise it.
    - Set `advanced.ipAddress.ipAddressHeaders: ['x-forwarded-for']`.
    - Make Caddy the only ingress. Caddy overwrites client XFF unless `trusted_proxies` is set. Under the Vite dev proxy, XFF is not trustworthy, which is acceptable in dev only.
- **M7, two dev origins against one Better Auth `baseURL` and Google redirect URI.**
  - `npm run dev` (Vite, `https://localhost:5173` or a LAN IP) and the compose stack (`https://localhost`) are different origins.
  - Better Auth needs both in `trustedOrigins`, and Google OAuth needs each redirect URI registered.
  - Google rejects private-IP redirect URIs, so Google sign-in cannot work on LAN devices.
  - It is also unverified that a `callbackURL` containing a hash route (`/#/song/x`) survives Better Auth's callback validation and redirect.
  - Fix: name one canonical dev origin for auth flows, and add an e2e test for the hash return.
- **M8, Drizzle 1.0 is at RC (1.0.0-rc.6).**
  - 0.45.4 is the right stable pin, and Better Auth's adapter already accepts both.
  - 1.0 changes the migration snapshot format and the relational-query API.
  - Fix: pin exact versions, and note "upgrade to 1.0 as its own story; regenerate migrations metadata".
- **M9, Fastify/Better Auth mounting details the spine leaves implicit.**
  - There is no official Fastify plugin. The documented pattern is a catch-all route that rebuilds a Fetch `Request` (re-serialising the parsed body) and calls `auth.handler`.
  - Session lookup in your own routes is `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`.
  - Fastify's `bodyLimit` defaults to 1 MiB and must be set to 5 MB (AD-22).
  - `@fastify/cors` is not needed, because the app is same-origin.
  - Fix: one sentence in AD-17 naming this pattern.

## Low

- **L1:** Better Auth telemetry is off by default (it ships `@better-auth/telemetry`). For AD-10 auditability, set `telemetry: { enabled: false }` or `BETTER_AUTH_TELEMETRY=0` explicitly.
- **L2:** the Better Auth schema CLI is now the `auth` package (1.7.30). `@better-auth/cli` is frozen at 1.4.21. Use `npx auth generate` to produce the Drizzle tables into `server/src/db/schema.ts`.
- **L3:** add `@types/pg` and `@types/node` (TS 6 `types: []`) to the server workspace.
- **L4:** "migrations at start" requires the `drizzle/` migrations folder to be copied into the api image. `migrate()` from `drizzle-orm/node-postgres/migrator` runs them. That is fine for one instance; a second instance would need a lock.
- **L5:** the Stack row could state "TypeScript 7.x exists; blocked by the typescript-eslint peer" so nobody bumps it by accident. typescript-eslint 8.76.0 is available; 8.73.0 is pinned.
- **L6:** `drizzle casing: 'snake_case'` (Conventions) must be set on both the `drizzle()` instance and `drizzle.config.ts`. Otherwise the generated SQL and the runtime column names diverge. Check this once against the Better Auth adapter.

## Counts

Critical 0 · High 4 · Medium 9 · Low 6
