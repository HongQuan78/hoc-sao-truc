---
title: 'App shell, tooling, CI and offline PWA foundation'
type: 'feature'
created: '2026-11-18'
status: 'done'
route: 'dispatch'
baseline_commit: 'NO_VCS'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/data-model.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** There is no code yet. Every later story needs the same seed: the pinned stack, lint-enforced layers, CI, routing, Gió Trúc theming, VI/EN strings, the versioned database and an installable offline shell. Without it, each story would invent these differently.

**Approach:** Scaffold the ARCHITECTURE-SPINE Structural Seed with create-vite `react-ts` at the pinned Stack versions. Add the CI gates, hash routes to placeholder screens inside the EXPERIENCE.md navigation (rail on desktop, bottom bar on phone), tokens generated from DESIGN.md with Ngày/Đêm themes, a catalog-backed `t()`, Dexie v1 with schemas for every data-model.md table, the AppError registry with an error boundary, and a prompt-update PWA. Wire it to the chosen static host with preview deploys.

## Boundaries & Constraints

**Always:**
- The spine's layer table is enforced by `eslint-plugin-boundaries`. `react/jsx-no-literals` is on for `features/` and `ui/`, and the gate is `npm run lint`.
- Use the exact Stack versions. Use Node 24 locally and in CI.
- Use only same-origin assets. Be Vietnam Pro is self-hosted and precached. No CDN, analytics or third-party script.
- Initial JS is 250 KB gzip or less. The precache uses explicit `globPatterns` and stays under 15 MB.
- Use `registerType: 'prompt'` and show the `app.update.ready` banner unless `pwa` reports an active practice or lesson (a store flag that stays false for now).
- Theme follows the OS by default and is applied as `[data-theme]` on `<html>`. Components use only token CSS variables, never raw hex.
- Every user-facing string goes through `t(key, params)` against `content/i18n/{vi,en}.json`. Keys are namespaced by feature. Vietnamese is the default.
- Dexie is version 1 only, with `versionchange` (close, then prompt a reload) and `blocked` handled. Every table has its `core/schemas` type.

**Never:**
- No real screen behaviour such as setup, tuner, audio, import or OSMD. Screens are placeholders only.
- No Tone.js, OSMD, pitch code or starter songs in this story.
- No settings UI for theme or language (story 15). The Settings record defaults are read, not edited.
- No UI component library.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Unknown route | `#/nope` | Redirects to `#/library` | N/A |
| Deep link | `#/song/abc` | The Song placeholder shows id `abc`, with the nav hidden and a back arrow | N/A |
| Dark OS | `prefers-color-scheme: dark` | `data-theme="dark"`, Đêm tokens | N/A |
| Missing key | `t('x.missing')` | Returns the key; a dev warning is logged | A coverage test fails on any vi/en key mismatch |
| DB blocked or versionchange | Another tab holds an old version | An i18n reload prompt; no crash | `AppError` `storage.blocked` |
| Render throws | A component error | Error screen with "Copy diagnostics" (version, UA, last 20 codes), kept in memory only | Never sent anywhere |
| Offline reload | SW installed, network off | The shell and all routes load | N/A |
| New deploy | A waiting SW | The update banner appears; reload happens only when the learner taps it | Suppressed while practising |

**Decisions (2026-11-18):**
- **Host:** the repo lives on GitHub and CI runs on GitHub Actions. Hosting is Cloudflare Pages through its Git integration, which builds production from `main` and a preview URL for every other branch. `public/_headers` sets `no-cache` on `/index.html` and `/sw.js` and `immutable` on `/assets/*`. Linking the Cloudflare account and the GitHub remote is a manual step for the human, documented in `README.md`.
- **Size:** the full spec is kept at about 2,150 tokens, accepted by the human.

</frozen-after-approval>

## Code Map

- No `src/` exists yet. This is a greenfield repo, and the root holds only `_bmad*`, `.claude/` and planning docs. Do not touch `_bmad/`, `_bmad-output/` or `.claude/`.
- Spine `Structural Seed` (layer tree), `Consistency Conventions` (routes, naming, environments, CI) and `Stack` (versions) are the authoritative scaffold.
- DESIGN.md frontmatter `colors` / `typography` / `rounded` / `spacing` are the token source. The `*-dark` twins map to `[data-theme="dark"]`.
- EXPERIENCE.md `Information Architecture` gives the 4 nav items (Bài nhạc · Máy đo nốt · Nhạc lý · Cài đặt). The rail collapses to icons below 1280px and becomes a bottom bar below 1024px. Song and Lesson hide the nav. The `T`/`B`/`N` shortcuts are part of the shell.
- data-model.md lists 7 tables: InstrumentProfile, Score, ExpectedNote, PracticeSession, NoteResult, LessonProgress and Settings.

## Tasks & Acceptance

**Execution:**
- [x] repo root -- `git init`, create-vite `react-ts` scaffold merged at root; pin deps; `.nvmrc` 24; `.gitignore` (node_modules, dist, dev-dist) -- seed
- [x] `eslint.config.js` -- typescript-eslint + boundaries (spine layer table) + `react/jsx-no-literals` -- AD-1, AD-11
- [x] `vite.config.ts` -- react, basic-ssl (`--host` dev), vite-plugin-pwa (prompt, manifest vi name "FlutePractice", icons, globPatterns, size cap), lazy chunk rules -- AD-10, AD-15
- [x] `scripts/gen-tokens.ts` → `src/ui/tokens.css` -- generated from DESIGN.md frontmatter; `npm run tokens`; a test asserts it is in sync -- spine Styling
- [x] `src/content/i18n/{vi,en}.json`, `src/app/i18n/` -- `t()`, `{address}` slot, language store default `vi`, key-parity test -- AD-11
- [x] `src/core/errors.ts`, `src/core/result.ts` -- `Result`, `AppError`, `ErrorCode` union (`storage.blocked`, `storage.version`, `content.schema`, `app.unknown`); a test requires `error.<code>.title/next` in both catalogs -- AD-12
- [x] `src/core/schemas/` -- types + validators for all 7 tables -- AD-8
- [x] `src/adapters/storage/db.ts`, `settings-repo.ts` -- Dexie `flutepractice` v1, versionchange/blocked → Result; settings defaults -- AD-8
- [x] `src/app/router`, `src/app/stores/`, `src/app/pwa/`, `src/app/error-boundary/` -- hash routes from spine Routing; settings/pwa stores; update banner; diagnostics -- AD-12, AD-15
- [x] `src/ui/` -- `NavRail`/`BottomBar`, `AppShell`, base type ramp, self-hosted Be Vietnam Pro -- DESIGN.md
- [x] `src/features/{setup,library,tuner,song,theory,settings}/` -- placeholder screens (title + i18n blurb) -- routes resolve
- [x] `.github/workflows/ci.yml`, `public/_headers`, `README.md` -- CI on push: typecheck, lint, Vitest, build, bundle-size check; Cloudflare Pages headers; README documents the dev, HTTPS LAN and Cloudflare/GitHub linking steps -- spine Repo & CI, Environments
- [x] `vitest` tests -- schemas, db v1 open with fake-indexeddb, i18n parity, error-key coverage, router fallback, theme attribute

**Acceptance Criteria:**
- Given a fresh clone on Node 24, when `npm ci && npm run check` runs, then typecheck, lint, tests and build all pass.
- Given a file in `features/tuner` that imports `adapters/` or `features/library`, when lint runs, then it fails.
- Given a JSX string literal in a feature, when lint runs, then it fails.
- Given a viewport ≥1024px, the left rail shows 4 items. Below 1024px, a bottom bar shows the same 4 items, each target at least 44px.
- Given a production build, the initial JS is 250 KB gzip or less, and no built asset references another origin.

## Implementation Notes

- create-vite 9.3.4 now scaffolds oxlint and TypeScript 7. Both were replaced with the spine's ESLint 10.15.0 and TypeScript 6.0.3.
- `eslint-plugin-react` 7.37.5 declares a peer dependency of ESLint 9.7 or lower. An npm `overrides` entry accepts ESLint 10. Only `react/jsx-no-literals` is used, and `scripts/lint-rules.test.ts` proves that it fires.
- Composition root: `src/App.tsx` and `src/main.tsx` sit outside the layer table, because `app/` may not import `ui/` or `features/`. App components (banners, error screen) use class names styled in `ui/base.css`.
- Per the I/O matrix, both `blocked` and `versionchange` surface as `storage.blocked`. `storage.version` is reserved for an IndexedDB `VersionError` on open.
- The bundle check's same-origin scan has an explicit allowlist of inert URLs: XML namespaces and documentation links inside error messages from React, Dexie and Workbox.
- `public/_headers` also sets a same-origin Content-Security-Policy. Later stories that need workers or wasm may have to widen it.

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-18). Layers: blind, edge-case, verification-gap.

| # | Finding | Verdict | Route | Evidence |
|---|---------|---------|-------|----------|
| 1 | Pre-render `applyTheme` in `main.tsx` leaks its OS listener | medium | patch | Cleanup discarded at `src/main.tsx:14`. An explicit theme would be overridden on every OS change. |
| 2 | `versionchange` reported as `storage.blocked`, not `storage.version` | false | reject | The frozen I/O matrix mandates `storage.blocked` for "DB blocked or versionchange". |
| 3 | Closed DB handle stays in `useStorageStore` after `versionchange` | medium | patch | `boot.ts` never clears `db`. Later repos would hit DatabaseClosedError. |
| 4 | Every non-`VersionError` failure maps to `storage.blocked` (quota, missing API) | low | reject | Rare in story 1: boot falls back to defaults and the shell still renders. The fix needs a new ErrorCode plus catalog keys. |
| 5 | Newer-schema DB opens silently; strict settings validation could later overwrite a newer record | maybe-false | defer | Story 1 has no settings writer. Settled by deciding Dexie 4 newer-version behaviour when the first `version(2)` lands. |
| 6 | `shape()` uses `key in fields`, so inherited names (`constructor`) pass | low | patch | `'constructor' in {}` is true. A direct fix with `Object.hasOwn`. |
| 7 | `abSection` from>to and the `noteKey` format are not validated | low | reject | No writer exists yet. The fix adds new checks. |
| 8 | `jsx-no-literals` not applied to `src/app/**` or `App.tsx` | low | reject | The frozen Always clause scopes the rule to `features/` and `ui/`. Current app TSX uses `t()` throughout. |
| 9 | No `eslint-plugin-react-hooks` | low | reject | Not required by the spine. The fix adds a dependency. |
| 10 | `lint-rules.test` misses some layer pairs | low | reject | The core pairs from the AC are covered. The fix adds tests for unlikely regressions. |
| 11 | Same-origin scan skips protocol-relative URLs in JS, IPs and ws:// | low | reject | The minified bundle has no such references today. Tightening it causes false positives on regex literals. |
| 12 | PWA icons are missing from the diff | false | reject | The diff generator excluded `*.png`. `public/icons/*.png` exist and are precached (29 entries). |
| 13 | CI depends on `_bmad-output/.../DESIGN.md`, which is not in the diff | medium | patch | Resolved at commit time: the planning artifacts are committed with the code. |
| 14 | All font subsets are precached | low | reject | The precache is 0.54 MB against a 15 MB budget. |
| 15 | Theme flash for a saved explicit theme; `largeText` and theme-color not applied | low | reject | No UI sets these until story 15. |
| 16 | A failed lazy chunk has no route-level boundary or retry | low | reject | Rare. The top-level boundary offers a reload. |
| 17 | No periodic `registration.update()`; `onRegisterError` and `applyUpdate` rejection unhandled | low | reject | The update is still picked up on the next launch. The fix adds timers and handlers. |
| 18 | Shortcuts fire on Song/Lesson, during IME composition, or on a keydown without a key | low | reject | No practice or inputs exist yet. EXPERIENCE.md defines T/B/N as global. |
| 19 | CSP grants `wasm-unsafe-eval` and `unsafe-inline` | low | reject | Harmless today. Story 2 (worklet) will tune it. |
| 20 | Diagnostics miss `unhandledrejection`; ErrorScreen reuses the `app.storage.reload` key | low | reject | Cosmetic and diagnostic only. |
| 21 | CI runs twice on PR branches; Cloudflare builds skip `check-bundle` | low | reject | Costs CI minutes only. CI still gates `check-bundle`. |
| 22 | `.env*` not gitignored | low | patch | A one-line direct correction. |
| 23 | `cancel-in-progress` applies to `main` | low | patch | A one-line expression change. |
| 24 | gen-tokens fails on a BOM or a null typography entry | low | reject | DESIGN.md has neither. |
| 25 | `registerPwa` `onNeedRefresh` wiring is untested | medium | patch | Verification-gap (pre-verified). Banner tests seed the store by hand. |
| 26 | App composition root is untested | medium | patch | Verification-gap (pre-verified). No test imports `App`. |
| 27 | Boot recovery paths (blocked-clear, invalid settings) are untested | medium | patch | Verification-gap (pre-verified). |
| 28 | `useDocumentSync` / `applyLanguage` are untested | low | patch | Verification-gap (pre-verified). |
| 29 | Shortcut guards (input target, modifiers) are untested | low | patch | Verification-gap (pre-verified). |
| 30 | Update banner "Để sau" path is untested | low | patch | Verification-gap (pre-verified). |
| 31 | The newer-DB test asserts almost nothing | maybe-false | defer | Merged with #5. It needs a decided contract first. |

## Design Notes

- Router: `wouter` with its hash location hook (small, hooks-only). i18n: an in-house `t()` over the JSON catalogs (no library needed for the MVP). The spine leaves both choices free.
- The token generator parses DESIGN.md YAML frontmatter, so DESIGN.md stays the single source of truth.
- `npm run check` = `tsc -b && eslint . && vitest run && vite build && node scripts/check-bundle.mjs`.

## Verification

**Commands:**
- `npm run check` -- expected: all stages pass
- `npm run build && npx vite preview` -- expected: the manifest and SW register; DevTools Offline mode lets the app reload

**Manual checks (if no CLI):**
- Resize the viewport through 1280, 1024 and 768 px: rail → icon rail → bottom bar. Toggle OS dark mode and confirm the Đêm tokens apply.
