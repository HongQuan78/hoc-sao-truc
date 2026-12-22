---
title: 'CI for the full stack'
type: 'chore'
created: '2026-12-21'
status: 'done'
baseline_commit: 'dd178c8f66d228c6413e8f88e5f8fe6c918a1a42'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** CI runs only `check` and `e2e`. Server typecheck, lint and unit tests, any test against a real Postgres, and the Docker image builds never run, so a broken backend or image can merge to `main` (CAP-22, spine Repo & CI convention; deferred from story 38).

**Approach:** Extend `.github/workflows/ci.yml` with three jobs beside `check` and `e2e`: `server` (typecheck, lint, unit, bundle), `integration` (a `postgres:18.7-alpine` service, the bundled API run against it: migrations, health, restart, missing env) and `images` (build `web` and `api` through compose, no push, plus a compose smoke test). Add a `server/test/integration/` harness that later stories (40–48) extend with ownership, idempotency, CSRF and hostile-MusicXML tests. No deploy job.

## Boundaries & Constraints

**Always:**
- Job ids are exactly `check`, `e2e`, `server`, `integration`, `images`; branch protection will require them by name. All run on every push and PR, with the existing concurrency and `permissions: contents: read`.
- Node jobs use `actions/setup-node@v4` with `node-version-file: .nvmrc` and the npm cache, then `npm ci`, like the existing jobs.
- `npm run server:check` = server lint (`eslint server`) + typecheck + unit + bundle, so the `server` job and a local run are the same command.
- Integration tests live in `server/test/integration/**/*.test.ts`, run by their own Vitest config, and are never picked up by the unit config or the root Vitest. They read `TEST_DATABASE_URL`; when it is unset they fail with a message naming it (never skip), so CI cannot pass vacuously.
- Integration tests run the built `server/dist/main.js` as a child process (the image's entry point), not `src/`.
- The `integration` job's Postgres is the service container `postgres:18.7-alpine` with a `pg_isready` health check; credentials are CI-only literals, not secrets.
- `images` builds with `docker compose build` from `compose.yaml` (no registry login, no push), then `docker compose up --wait`, checks `https://localhost:8443/api/v1/health` returns `ok` through Caddy with the CSP header, and always tears down with `docker compose down -v`.
- `server/tsconfig.json` type-checks `test/`; root ESLint already covers `server/**`.

**Never:**
- No deploy, publish, registry push or secret usage. No change to app behaviour, `compose.yaml`, the Dockerfiles or `public/_headers` (a bug found by the new jobs is fixed only if needed to make them pass, and recorded).
- No auth, ownership or MusicXML tests yet (stories 40–48 add them to the harness).
- Claude does not change GitHub repository settings: branch protection is the human's done checkpoint.

**Decisions (agent, recorded):** the compose smoke test in `images` is added because Docker is not available on the dev machine and story 38's "clean clone" and "restart" rows are otherwise unproven; the integration "restart" check runs the bundle twice against one database.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Fresh DB | bundle started with `TEST_DATABASE_URL` | migrations applied, `GET /api/v1/health` 200 `{status:'ok'}`, `no-store` | — |
| Restart | bundle stopped with SIGTERM (exit 0), started again | health 200; `drizzle.__drizzle_migrations` row count equals the journal's entries | — |
| Missing env | bundle started without `DATABASE_URL` | exits 1; stderr names `DATABASE_URL` | — |
| DB unreachable | bundle started with a URL to a closed port | exits 1 (startup failed) | — |
| No test DB | integration run without `TEST_DATABASE_URL` | run fails naming `TEST_DATABASE_URL` | — |
| Broken image | a Dockerfile step fails | `images` job fails | — |

</frozen-after-approval>

## Code Map

- `.github/workflows/ci.yml` -- existing `check` and `e2e` jobs (checkout@v4, setup-node@v4, `npm ci`). Add `server`, `integration`, `images`. Leave the two existing jobs unchanged.
- `package.json` -- `server:check` is `npm -w server run check`; change to `eslint server && npm -w server run check`. Add `server:integration` (`npm -w server run test:integration`).
- `server/package.json` -- scripts `typecheck`, `test`, `build`, `check`. Add `test:integration` (`npm run build && vitest run --config vitest.integration.config.ts`).
- `server/vitest.config.ts` -- unit config, `include: ['src/**/*.test.ts']`; already excludes `test/`. Leave it.
- `server/vitest.integration.config.ts` (new) -- node env, `include: ['test/integration/**/*.test.ts']`, `fileParallelism: false`, generous `testTimeout` (child-process start).
- `server/tsconfig.json` -- `include` gains `test` and `vitest.integration.config.ts`.
- `server/src/main.ts` -- entry; exits 1 with a JSON line on `ConfigError` (`variable` field) or startup failure; SIGTERM → `close()` → exit 0. `PORT=0` is accepted by `config.ts`, but the bound port is not printed in a parseable way, so tests pick a free port first (`net.createServer().listen(0)`).
- `server/drizzle/meta/_journal.json` -- `entries.length` is the expected migration row count; read it in the test, do not hard-code 1.
- `server/test/integration/` (new) -- `harness.ts` (require `TEST_DATABASE_URL`, free port, spawn `dist/main.js` with env, wait for health, stop with SIGTERM, query with `pg`), `bundle.test.ts` (matrix rows).
- `compose.yaml` -- web on `${WEB_HTTPS_PORT:-8443}`, `api` healthcheck, `db` TCP healthcheck; `--wait` relies on these. Do not edit.
- `README.md` -- "Full stack (Docker)" section and the scripts table; add `server:integration` and how to run it against a local Postgres (`docker run … postgres:18.7-alpine`).
- No Docker or Postgres on the dev machine: verify the harness locally against a throwaway PGlite socket server in the scratchpad (not committed), as story 38 did; the `images` job is verified only in CI.

## Tasks & Acceptance

**Execution:**
- [x] `server/vitest.integration.config.ts`, `server/package.json`, `server/tsconfig.json`, root `package.json` -- integration config and scripts; `server:check` gains lint -- CAP-22.
- [x] `server/test/integration/harness.ts`, `server/test/integration/bundle.test.ts` -- the harness and the matrix rows -- AD-23, AD-24.
- [x] `.github/workflows/ci.yml` -- `server`, `integration` (service container, `TEST_DATABASE_URL`, artifact-free), `images` (compose build, up `--wait`, curl health + CSP, `down -v` in an `if: always()` step) -- Repo & CI convention.
- [x] `README.md` -- CI jobs and the integration command.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- no edit; story 38's server-CI entry is closed by this story (note in Implementation Notes).

**Acceptance Criteria:**
- Given the repo, when `npm run check`, `npm run server:check` and `npm run e2e` run, then all pass.
- Given a reachable Postgres, when `TEST_DATABASE_URL=… npm run server:integration` runs, then every matrix row passes.
- Given a push, when CI runs, then all five jobs run and a failing server unit test, integration test or image build fails the run (verified on the first CI run of this branch).
- Given the five jobs are green on GitHub, when the human enables branch protection on `main` requiring them, then the story is done (human checkpoint).

## Spec Change Log

## Verification

**Commands:**
- `npm run check` -- expected: pass
- `npm run server:check` -- expected: lint, typecheck, unit, bundle pass
- `TEST_DATABASE_URL=<pglite socket> npm run server:integration` -- expected: all integration tests pass (local stand-in for Postgres)
- `npm run e2e` -- expected: pass

**Manual checks:**
- First GitHub Actions run on this branch: five jobs green.

## Implementation Notes

- Closes story 38's deferred server-CI entry in `deferred-work.md` (server typecheck/lint/unit, real-Postgres tests and image builds now run in CI); the file itself is not edited.
- `server/vitest.integration.config.ts` adds a `globalSetup` (`test/integration/global-setup.ts`) that fails the whole run when `TEST_DATABASE_URL` is unset or `dist/main.js` is missing, so there is no vacuous pass.
- The harness wipes the test database (`DROP SCHEMA drizzle/public CASCADE`) before the bundle suite, so "Fresh DB" holds on reruns locally; README warns to use a throwaway database.
- Windows cannot deliver SIGTERM (Node's `kill('SIGTERM')` terminates the child), so the exit-0-on-SIGTERM assertion runs on POSIX only; on Windows the test only checks the process stopped. CI (Linux) asserts exit 0.
- `images` dumps `docker compose ps`/`logs` on failure (no artifact upload) and tears down with `down -v` under `if: always()`. The health curl retries for up to ~20 s because `web` has no compose healthcheck, so `--wait` only waits for it to be running.
- Verified locally against a PGlite socket server in the scratchpad (`@electric-sql/pglite-socket`, `--max-connections 20`), not committed: 4/4 integration tests pass and pass again on rerun; an unset `TEST_DATABASE_URL` fails the run naming it; an unreachable test database fails the run. The `images` and `integration` jobs are verified only in CI.
- No bug in app code, compose, Dockerfiles or `public/_headers` was found or changed.
- Matrix audit (orchestrator): "No test DB" had no automated test. Added `server/test/integration/harness.unit.test.ts` (unset/blank `TEST_DATABASE_URL` throws naming it; global setup fails the run). It runs in the unit suite: `server/vitest.config.ts` now also includes `test/**/*.unit.test.ts`, and the integration config excludes `**/*.unit.test.ts`. "Broken image" is CI-only by nature (any failing `docker compose build` step fails `images`).

## Review Triage Log

Pass 1 (blind hunter B, edge-case hunter E, verification gap G):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| E1 | `exited` resolves on 'exit', before stdio drains; stderr assertions can flake | medium | Node fires 'exit' possibly before child stdio closes; `runBundleToExit` reads stderr right after → patch ('close') |
| B3 | no `timeout-minutes` on the new jobs (360 min default) | medium | a stuck pull/build or hung child holds the run and blocks merge → patch |
| B4/G-o1 | `images` smoke does not cover story 38's Restart row nor app/Mailpit reachability of Clean clone | medium | the job is build → up → curl health → down; the recorded decision cites both rows → patch (stop/up again, migration count, `/` and Mailpit curls) |
| B13 | error text suggests port 5432, README uses 55432; a copied URL could hit a real local Postgres that gets wiped | medium | `requireTestDatabaseUrl` message vs README recipe → patch (align, say it wipes) |
| B5 | CSP header checked only for presence | low | a CSP missing `default-src 'self'` passes; direct correction → patch |
| B2/E3 | health probe fetch has no timeout; deadline unchecked while it hangs | low | listen happens after migrations and ping has a 5 s pool timeout, so rare; fix is one option → patch |
| B1/E6/G-o2a | win32 branch of `expectStops` asserts nothing | low | an 'exit' event always sets code or signal; deletion → patch |
| B6 | integration config comment says unit config is src/ only | low | this diff added `test/**/*.unit.test.ts` to it → patch |
| B12/E9 | `ps && logs` skips logs if ps fails | low | direct correction → patch |
| E5 | harness wipes whatever `TEST_DATABASE_URL` names | low | the compose db is not published; README and (now) the error text say throwaway; a name guard adds a branch → rejected |
| B7 | missing-bundle branch of global setup untested | low | needs fs mocking; `server:integration` always builds first → rejected |
| B8/G-o2b | DB-unreachable test pins the exact log message / a listen failure would also match | low | the port is freshly freed, so listen does not fail; message is main.ts's contract → rejected |
| B9 | second `freePort` may equal the first | false | even if equal nothing listens there; the bundle connects to Postgres before it listens, so the DB port stays closed |
| B10 | `resetDatabase` changes `public` ownership; only one describe resets | low | superuser role in CI, no extensions yet; later stories choose their reset convention → rejected |
| B11 | restart test depends on the previous test; `DATABASE_URL: undefined` redundant | false | the test boots twice itself, so run alone it still proves migrate-then-skip; the override is harmless |
| E2 | spawn 'error' surfaces after 30 s as "not healthy" | low | spawning `process.execPath` does not fail in practice → rejected |
| E4 | a timed-out `startBundle` can orphan the child | low | needs a tracking set; the startup deadline (30 s) is below the test timeout (60 s) → rejected |
| E7 | port race between `freePort` and listen | low | rare on CI runners; fix needs a log-parsing handshake → rejected |
| E8 | stale `dist/main.js` when vitest is run directly | low | `server:integration` builds first; direct runs are a dev choice → rejected |
| E10 | PUBLIC_ORIGIN-missing not tested at bundle level | false | the matrix names `DATABASE_URL`; `config.test.ts` covers PUBLIC_ORIGIN |
| G | no verification gaps in the wiring, matrix rows or No-test-DB path | — | — |
