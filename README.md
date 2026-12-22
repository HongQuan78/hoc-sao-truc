# FlutePractice

A free practice room for self-taught sáo trúc (Vietnamese bamboo flute) learners. It is an offline-capable PWA with no traffic to any other origin. The Tuner, the lessons and the starter songs need no account and no server; importing songs and saving practice runs need an account (see [Accounts](#accounts)).

The architecture lives in `_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md`, and the visual tokens in the UX `DESIGN.md` next to it.

## Requirements

- Node.js 24 (see `.nvmrc`; `nvm use` picks it up)
- npm 11 or newer (ships with Node 24)

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on all interfaces over HTTPS (`vite --host` + `@vitejs/plugin-basic-ssl`). |
| `npm run build` | Production build into `dist/`, including the service worker and manifest. |
| `npm run preview` | Serves `dist/` locally to try the PWA (install, offline reload, update banner). |
| `npm run typecheck` | `tsc -b` |
| `npm run lint` | ESLint, including layer boundaries (`eslint-plugin-boundaries`) and `react/jsx-no-literals`. |
| `npm test` | Vitest. |
| `npm run tokens` | Regenerates `src/ui/tokens.css` from the DESIGN.md frontmatter. A test fails if it is out of sync. |
| `npm run icons` | Regenerates the PWA icons in `public/icons/`. |
| `npm run check` | The CI gate: `tsc -b && eslint . && vitest run && vite build && node scripts/check-bundle.mjs`. |
| `npm run server:check` | The API workspace (`server/`): `eslint server`, `tsc --noEmit`, its unit tests (Vitest), and the esbuild bundle to `server/dist/main.js`. |
| `npm run server:integration` | Builds the bundle and runs `server/test/integration/` against the Postgres in `TEST_DATABASE_URL` (see below). Fails if it is unset. |
| `npm run e2e` | Playwright against the production build, with the account API stubbed. |
| `npm run e2e:stack` | Playwright (`e2e/stack/`) against the running Docker stack: accounts with real mails in Mailpit. Start the stack first. |
| `npm run stack` | `docker compose up --build`: the full stack (see below). |

`scripts/check-bundle.mjs` fails the build if the initial JS is over 250 KB gzip, if the precache is over 15 MB, or if any built file references another origin.

## Local development

```sh
nvm use
npm ci
npm run dev
```

Open the `https://localhost:5173/` URL that Vite prints. The certificate is self-signed, so the browser shows a warning the first time; accept it for this local URL.

### Testing on a phone or tablet over the LAN

The microphone needs a secure context, so the dev server is HTTPS on purpose.

1. Connect the phone or tablet to the same Wi-Fi as the computer.
2. Run `npm run dev` and use the `Network:` URL it prints, for example `https://192.168.1.20:5173/`.
3. Accept the self-signed certificate warning on the device (Safari: "Show Details → visit this website"; Chrome: "Advanced → Proceed").
4. If the device cannot connect, allow Node.js through the computer's firewall for private networks.

### Trying the offline PWA

```sh
npm run build
npm run preview
```

Open the preview URL, wait for the service worker to install (DevTools → Application → Service workers), then tick **Offline** in DevTools and reload: the shell and every route still load. After a new build, a waiting worker shows the "Đã có phiên bản mới" banner, and the page reloads only when you tap **Tải lại**.

`e2e/success-signal.spec.ts` checks the whole success signal automatically (setup → Chờ → Results → drill, then offline), on desktop Chrome and an emulated Android phone. The real-device check is the manual [success-signal checklist](docs/success-signal-checklist.md), run on the Cloudflare Pages preview URL (see below): Chrome won't register the service worker over the self-signed dev certificate.

## Full stack (Docker)

The online phase adds an API (`server/`: Fastify on Node 24, Drizzle on Postgres). With only Docker installed, one command starts everything:

```sh
docker compose up        # or: npm run stack (rebuilds the images)
```

| Service | What it is | URL |
| --- | --- | --- |
| `web` | Caddy: the built app, `/api` proxied to `api`, local HTTPS, CSP and security headers | `https://localhost:8443` |
| `api` | The bundled API (`server/dist/main.js`). Applies pending migrations, then listens. | `http://127.0.0.1:3000` (for `npm run dev`) |
| `db` | `postgres:18.7-alpine`, data in the `db_data` volume | not published |
| `mail` | Mailpit, catches every mail the API sends | `http://localhost:8025` |

- **Certificate.** Caddy signs `localhost` with its own local CA (kept in the `caddy_data` volume), so the browser warns the first time. Accept the warning for `https://localhost:8443`, or trust the CA: `docker compose cp web:/data/caddy/pki/authorities/local/root.crt .` and import it into your OS or browser. The service worker only registers once the certificate is trusted.
- **Check it.** `https://localhost:8443/api/v1/health` answers `{"status":"ok"}`; `docker compose ps` shows `db` and `api` as healthy.
- **Restarting** keeps the data and skips migrations that already ran. `docker compose down -v` deletes the volumes (database and CA).
- **Hot reload against the stack.** Start the stack, then `npm run dev`: Vite proxies `/api` to the compose API on `127.0.0.1:3000`, so app and API still share one origin. Point it elsewhere with `API_PROXY_TARGET=http://host:port npm run dev`. The API accepts changes only from its `PUBLIC_ORIGIN`, so the proxy presents the dev server's own origin as `https://localhost:8443`; if the API runs with another `PUBLIC_ORIGIN`, set the same value for `npm run dev`.
- **Configuration** is environment-only. `compose.yaml` has dev-only defaults, so no `.env` is needed; [`.env.example`](.env.example) documents every variable (`WEB_HTTPS_PORT`, `PUBLIC_ORIGIN`, `DATABASE_URL`, `AUTH_SECRET`, `SMTP_URL`, `MAIL_FROM`, `LOG_LEVEL`, `SEED_DEV_DATA`, …). If you change `WEB_HTTPS_PORT`, `PUBLIC_ORIGIN` follows it. The API exits at start, naming the variable, when a required one is missing.
- **Migrations** live in `server/drizzle/` and are forward-only. After changing `server/src/db/schema.ts`, run `npm -w server run db:generate` and commit the new file.

### Accounts

Learners sign up with an email and a password (Better Auth on the API, sessions in Postgres, an httpOnly cookie in the browser). The email must be confirmed before the first sign-in.

- **Dev login:** `dev@giotruc.test` / `giotruc-dev`, already confirmed. It is seeded when `SEED_DEV_DATA=true`, the compose default. Never turn that on anywhere others can reach.
- **Mail inbox:** nothing leaves your machine. Open Mailpit at `http://localhost:8025` for the confirmation and reset mails. Their links use `PUBLIC_ORIGIN`, so they open `https://localhost:8443`, also when you signed up through `npm run dev`.
- **Secrets:** set your own `AUTH_SECRET` (at least 32 characters) outside local development. Changing it signs everybody out.
- **Limits:** sign-up, sign-in and mail requests are limited per client address, in development too. "Thử lại sau ít phút nhé." means you hit one; restarting the `api` service clears the counters.
- **Where the data is:** until the server library arrives (story 42), a signed-in learner's songs and runs stay in that browser's IndexedDB. Two accounts on one browser see the same songs. Guests' runs are not saved.

With the stack up, `npm run e2e:stack` checks the whole flow (once per machine: `npx playwright install chromium`).

### Integration tests (real Postgres)

`server/test/integration/` starts the built bundle (`server/dist/main.js`, the image's entry point) as a child process against a real Postgres and checks migrations, health, restart, start-up failures and accounts (with an SMTP server inside the test). Later API stories add their tests there. The tests **wipe** the database they are given, so use a throwaway one:

```sh
docker run --rm -d --name fp-test-db -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=flutepractice -e POSTGRES_PASSWORD=flutepractice-ci-only -e POSTGRES_DB=flutepractice_test \
  postgres:18.7-alpine
TEST_DATABASE_URL=postgres://flutepractice:flutepractice-ci-only@127.0.0.1:55432/flutepractice_test npm run server:integration
docker stop fp-test-db
```

Without `TEST_DATABASE_URL` the run fails (it never skips). On Windows the SIGTERM-exits-0 check is relaxed, because Windows cannot deliver SIGTERM; CI (Linux) checks it.

## Project layout

```text
src/
  core/        pure TypeScript: schemas, errors, Result (no DOM, React or Dexie)
  adapters/    browser APIs behind ports (storage/db.ts: Dexie "flutepractice" v1)
  app/         router, i18n, stores, pwa, error boundary, storage boot
  ui/          Gió Trúc tokens (generated), base styles, AppShell, NavRail, BottomBar
  features/    one folder per screen (placeholders in story 1)
  content/     data files: i18n/{vi,en}.json
  App.tsx, main.tsx   composition root, which joins app/, ui/ and features/
server/        API workspace: src/{routes,services,db}, main.ts; drizzle/ migrations; Dockerfile
Dockerfile, Caddyfile, compose.yaml   the web image and the compose stack
```

The spine's layer table is enforced by `npm run lint`. For example, a feature may not import `adapters/` or another feature. `server/` may import only `src/core` from the web tree, and nothing in `src/` may import `server/`.

## Hosting: Cloudflare Pages + GitHub (one-time manual setup)

CI runs on GitHub Actions (`.github/workflows/ci.yml`) on every push and pull request, as five jobs:

| Job | What it runs |
| --- | --- |
| `check` | `npm run check` (the web app gate) |
| `e2e` | `npm run e2e` (Playwright, Chromium) |
| `server` | `npm run server:check` (API lint, typecheck, unit tests, bundle) |
| `integration` | `npm run server:integration` against a `postgres:18.7-alpine` service container |
| `images` | `docker compose build` (no push) and `docker compose up --wait`, then: health through Caddy (`ok`, CSP with `default-src 'self'`), the app shell (`https://localhost:8443/`) and the Mailpit UI (`http://localhost:8025/`) answer 200; `npm run e2e:stack` (sign up, mailed links, sign in, reset); `docker compose stop` and `up --wait` again, health still `ok` and the applied migration count equals the journal's entries; always `docker compose down -v` |

CI deploys nothing. Cloudflare Pages builds production from `main` and a preview deployment for every other branch. Both steps below need a human with account access.

1. **Create the GitHub repository** and push this repo:
   ```sh
   git remote add origin https://github.com/HongQuan78/hoc-sao-truc.git
   git push -u origin main
   ```
2. **Connect Cloudflare Pages:** in the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**. Authorize the Cloudflare GitHub app for this repository and select it.
3. **Build settings:**
   - Framework preset: *None* (or *Vite*)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Production branch: `main`
   - Node version: read from `.nvmrc` (24). If the build image ignores it, add the environment variable `NODE_VERSION=24`.
4. **Preview deployments:** under **Settings → Builds & deployments**, keep preview deployments enabled for *All non-production branches*. Every branch then gets its own HTTPS URL, such as `<branch>.<project>.pages.dev`. Run the manual [success-signal checklist](docs/success-signal-checklist.md) on that URL, on desktop Chrome and on an Android phone with Chrome (install and offline included).
5. **Branch protection:** in GitHub branch protection for `main`, require all five CI statuses: `check`, `e2e`, `server`, `integration` and `images`.

`public/_headers` is copied into `dist/` and applied by Cloudflare Pages. It serves `/index.html`, `/sw.js` and the manifest with `no-cache`, serves `/assets/*` as `immutable`, and sets a same-origin-only Content-Security-Policy.

## Credits

The flute playback samples in `public/samples/flute/` come from the [University of Iowa Musical Instrument Samples](https://theremin.music.uiowa.edu/MIS.html) (concert flute, non-vibrato, mf; Lawrence Fritts, University of Iowa Electronic Music Studios), which are free to use without restrictions. `scripts/prep-flute-samples.mjs` rebuilds them (dev-time only: `node scripts/prep-flute-samples.mjs`); see `public/samples/flute/LICENSE.txt`.

## Privacy

An account stores a display name, an email address, a hashed password and its sessions (with the IP address and browser they started from) in the API's database. There is no analytics, telemetry, CDN or third-party script. Fonts (Be Vietnam Pro) are self-hosted and precached. "Copy diagnostics" on the error screen only copies to your clipboard; nothing is sent anywhere.
