---
title: 'Storage ports and data mode'
type: 'refactor'
created: '2026-12-17'
status: 'done'
baseline_commit: 'e4be244f7bda843e1ff9f2554a617e2fbc15f0b7'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/data-model.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Stores and `app/practice`/`app/library` build Dexie repositories directly from a raw DB handle. The online phase needs a second (remote) adapter, per-device settings that never leave the device, and an offline mode for signed-in devices. None of these fit today's wiring (spine AD-8, CAP-14).

**Approach:** Declare one repository interface per table in `core/ports`. Make a new `app/data` the only owner of the DB handle, the adapters and the data mode (`unknown | guest | migrating | remote`, stamped with epochs), and enforce that by lint. Dexie version 3 moves `Settings.device` into its own `DeviceSettings` row and adds `revision` to the ExpectedNote key. A device marked `lastSignedIn` that starts offline enters `unknown`: an in-memory adapter set with the default profile, so the Tuner, lessons and starters work and nothing user-owned is written.

## Boundaries & Constraints

**Always:**
- Ports cover InstrumentProfile, Score, SongPref, LessonProgress, Practice (sessions + results), ExpectedNote, `SyncedSettingsRepo` (Settings without `device`) and `DeviceSettingsRepo`. Method shapes stay as today's repos, returning `Result`.
- Only `src/app/data/**` may import `src/adapters/storage/**` (and future `src/adapters/remote/**`). The ESLint boundaries rule fails otherwise, tests included.
- `DeviceSettingsRepo` is always Dexie, in every mode. Fields: `micOffsetMs`, `tapOffsetMs`, `headphoneHintSeen`, `latencyHintSeen`, `lastSignedIn` (default false).
- Dexie v3 `upgrade()`: copy `Settings.device` (merged over the defaults) into the `DeviceSettings` row, strip `device` from `Settings`, and clear `ExpectedNote` (new key `[scoreId+revision+transpose+parserVersion+noteKey]`). v1→v3 and v2→v3 migration tests are required, and an older build must still refuse a v3 DB with `storage.version`.
- ExpectedNote `revision`: starters use `contentVersion`, guest imports use 1.
- Epoch `{ n, mode, userId|null }`. Every `app/data` call is stamped at its start. If the epoch changed by the time it finishes, the result is `err('auth.sessionChanged')` (a new ErrorCode with vi/en catalog entries). A mode switch bumps the epoch and posts on `BroadcastChannel('flutepractice-data')`; other tabs reload on that message.
- Boot picks the mode: if `lastSignedIn` is true and `navigator.onLine` is false, the mode is `unknown`; otherwise it is `guest`. `lastSignedIn` online stays `guest` until story 40 adds auth.
- In `unknown` mode, user repos are in-memory and session-only: they are seeded with `DEFAULT_SETTINGS` and the default profile "Sáo Rê · 6 lỗ" (A4 440), and starters come from content with no upsert. First-run setup is suppressed. Settings, A4 and lesson changes apply for the session with no save-failed toast. Library shows the starters plus "Bài của bạn cần kết nối mạng. Bài mẫu, Máy đo nốt và Nhạc lý vẫn dùng được." (en equivalent) in place of the learner's songs.
- Decision (human, 2026-12-18): in `unknown` mode every import entry point is hidden — the shell "Nhập bài" action, the global drop zone, the Library drop hint and the Song screen's import.
- Guest behaviour, storage notices (`storage.blocked`/`version`/`write`) and save-failed toasts are unchanged.

**Never:**
- No `adapters/remote`, auth, sign-out abort flow, `migrating`/`remote` transitions in use, or upload (stories 40–43). The types and the switch API accept them; nothing enters them yet.
- No change to the DB name or the other table names. No rewrite of v1/v2 rows other than `Settings`.
- Features never import `app/data` adapters or the Dexie handle.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| v2 upgrade | Settings `device {micOffsetMs: 42, tapOffsetMs: 10, headphoneHintSeen: true}` | DeviceSettings `{42, 10, true, latencyHintSeen: false, lastSignedIn: false}`; Settings has no `device`; ExpectedNote empty | upgrade throws → `storage.write` notice as today |
| v1 upgrade | v1 DB, Settings without `device` | DeviceSettings defaults; SongPref table exists | — |
| Fresh guest | empty DB, online | mode `guest`, setup redirect as today | — |
| Unknown | `lastSignedIn: true`, offline at boot | mode `unknown`; no redirect; active profile "Sáo Rê · 6 lỗ"; no Dexie writes except DeviceSettings | — |
| Stale op | epoch bumped mid-call | caller gets `auth.sessionChanged`; result discarded | not toasted as save-failed |
| Other tab | receives a mode-change message | `location.reload()` | — |

</frozen-after-approval>

## Code Map

- `src/adapters/storage/db.ts` -- `SCHEMA_V1/V2`, `SCHEMA_VERSION=2`, `openDb`, `FlutePracticeDb`; no `upgrade()` yet. Add V3 + upgrade here.
- `src/adapters/storage/*-repo.ts` -- `createXRepo(db)` factories. Make them `implements` the ports; `settings-repo.withDefaults` deep-merges `device` (move to the device repo).
- `src/adapters/storage/expected-note-repo.ts` -- `ExpectedNoteKey {scoreId, transpose, parserVersion}`. Add `revision`.
- `src/core/schemas/settings.ts:19-27,60,80` -- `DeviceSettings` is nested in `Settings`. Split it into its own type, default and validator.
- `src/core/errors.ts` -- `ERROR_CODES`; the catalog test enforces the vi/en keys.
- `src/app/storage/boot.ts` -- `bootStorage(dbName?)`: opens, hydrates, upserts starters, handles the open-failure fallback. Delegate to `app/data`.
- `src/app/stores/storage-store.ts` -- holds `db: FlutePracticeDb` (an adapter type, which becomes illegal). Replace it with `ready: boolean`; keep `issue`.
- Direct repo users to rewire through `app/data`: `app/stores/{settings,profile,library,theory}-store.ts`, `app/library/starters.ts` (`upsertStarter(db, …)`), `app/practice/history.ts`, `app/practice/save-run.ts` (`RunSaverDeps.db`), `app/practice/index.ts:70-82`.
- `settings.device` readers/writers to move to a device-settings store: `app/practice/index.ts:72-82`, `snapshot.ts:28`, `timed-session.ts:72`, `latency-calibration.ts:177`, `features/settings/LatencyCard.tsx:133-180`, `features/theory/TapStep.tsx:91`.
- `features/theory/LessonScreen.tsx:32`, `TheoryScreen.tsx:285` -- read `s.db` as a readiness signal. Switch them to `s.ready`.
- `src/app/router/first-run.ts` -- setup redirect guard. Add an `unknown`-mode suppression.
- `src/features/setup/ensure-profile.ts` -- the "Sáo Rê" name/tông defaults (`DEFAULT_TONG`, `settings.flute.defaultName`). Reuse the values only; features can't be imported from app, so move the constants to `app/` or `core/`.
- `src/app/network` -- `navigator.onLine` snapshot helper.
- Tests: about 25 files do `import 'fake-indexeddb/auto'` and use unique DB names. `profile-store.test.ts` spies on `db.Settings.put`; switch it to a port spy. `storage.test.tsx` imports `SCHEMA_*`; `db.test.ts` has the upgrade-test pattern.
- e2e seeding `Settings.device`: `e2e/settings.spec.ts:143-165`, `signoff.spec.ts:51`, `tempo-mode.spec.ts:19-43`, `wait-mode.spec.ts:100`. Write a v3 `DeviceSettings` row instead.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/schemas/settings.ts`, `src/core/errors.ts`, catalogs -- split `Settings`/`DeviceSettings` (+`lastSignedIn`, `id`), add `auth.sessionChanged` -- schema per data-model.
- [x] `src/core/ports/*.ts` -- one interface per table plus `AdapterSet` and `DataMode`/`Epoch` types -- AD-8 ports.
- [x] `src/adapters/storage/db.ts` + repos -- V3 schema/upgrade, `DeviceSettings` repo, revision-keyed ExpectedNote, `implements` ports; `db.test.ts` v1→v3, v2→v3, refusal tests.
- [x] `src/app/data/{index,mode,memory}.ts` -- the handle owner, mode machine, epochs, BroadcastChannel, in-memory adapter set for `unknown`; unit tests for mode choice, stale epoch and cross-tab reload.
- [x] `src/app/storage/boot.ts`, `src/app/stores/*`, `src/app/library/starters.ts`, `src/app/practice/*` -- call `app/data` only; new device-settings store; unknown-mode starters in memory.
- [x] `src/app/router/first-run.ts`, `src/features/library/*`, `src/features/theory/*`, `src/features/settings/LatencyCard.tsx`, `TapStep.tsx` -- readiness flag, device store, unknown-mode notice and no redirect.
- [x] `eslint.config.js` -- restrict `adapters/storage`/`adapters/remote` imports to `src/app/data/**`.
- [x] Existing unit and e2e tests -- update the seeding to v3 rows and the port spies.

**Acceptance Criteria:**
- Given the repo, when `npm run lint` runs, then no file outside `src/app/data/**` imports `src/adapters/storage`, and adding such an import fails lint.
- Given an unknown-mode boot, when the learner opens the Tuner, a lesson and a starter song and practises, then everything works on "Sáo Rê · 6 lỗ" and IndexedDB user tables are unchanged.
- Given a guest on a migrated v3 DB, when they use the app as before, then all existing unit and e2e tests pass with only seeding changes.

## Implementation Notes

- Dexie cannot change a primary key in place: an intermediate version 2.5 (native 25) drops ExpectedNote and version 3 recreates it, all in one upgrade transaction. `SCHEMA_VERSION` is 3.
- A failed v3 content upgrade rolls back and opens as `storage.write`; `upgrades.v3` is exported as a test seam.
- `app/data` = `index.ts` (handle, `data.run/repos/switchMode`, `openData/closeData/suspendData`), `mode.ts` (boot mode, epoch machine, BroadcastChannel), `memory.ts` (unknown-mode adapters). `storage-store` holds `ready` instead of `db`.
- Unknown mode: starters and practice runs live in the memory adapter for the session; DeviceSettings stays Dexie. `remote` has no adapter set yet (`data.repos()` null) until story 42.
- "Sáo Rê" default moved to `app/stores/default-profile.ts`; `ensure-profile.ts` reuses it. New `app/stores/device-settings-store.ts`, `app/network/snapshot.ts`.
- Lint: `src/adapters/storage` and `src/adapters/remote` are their own boundaries element, reachable only from `src/app/data` (a probe import from `app/stores` fails).
- The Settings repo drops a leftover `device` on read, so a v2-shaped row still validates.
- Added during task verification: a `save-failed.test.ts` case proving that a write dropped by a mode switch (`auth.sessionChanged`) raises no save-failed toast.

## Spec Change Log

- Loop 1 (review pass 1, finding E2/B1): import still worked in `unknown` mode, and the song was saved to memory then hidden and lost. The human decided to hide every import entry point in `unknown` (now in the frozen block). Known-bad state avoided: an invisible, lost import. With the human's agreement this was applied as a targeted patch, not a revert and re-derivation. KEEP: everything else in the pass-1 implementation (ports, `app/data`, v3 migration, memory adapters, lint element).

## Review Triage Log

Pass 1 (blind hunter B, edge-case hunter E, verification gap G):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| E2/B1 | Import (shell button, drop zone, Song screen) still works in `unknown`; song saved to memory, hidden by the notice, lost on reload | medium | `App.tsx:158-212` still wire `openImport`/`DropZone`; spec does not say how import behaves in `unknown` → intent_gap (asked the human) |
| G1/B6 | Lint boundary has no test in `scripts/lint-rules.test.ts` | medium | pre-verified; reordering `elements` passes all tests → patch |
| G2/B10c | No test that a device write in `unknown` reaches IndexedDB, nor a lesson write there | medium | pre-verified; boot test only reads the row → patch |
| B10b | Unknown boot test claims "no save-failed toast" but never checks the queue | low | direct assertion → patch |
| B10a | e2e "unchanged" snapshot excludes ExpectedNote | low | `offline-account.spec.ts:62` filters it; memory mode must not write the cache → patch |
| B2 | `auth.sessionChanged` copy says "wasn't saved" though the write may have landed | low | `mode.run` checks the epoch after the op → patch (copy) |
| B3 | `replace()` bumps the epoch, so a versionchange close reports `auth.sessionChanged` | low | `mode.ts` `replace` calls `set` → patch: only start/switch bump |
| B9 | `closeData()` leaves `useDataModeStore` at `unknown` | low | `offline-account.test.tsx` resets it by hand → patch |
| E1 | Device write that lands, then an epoch bump, is reported failed and not mirrored | low | needs a switch mid-write; no runtime switch exists yet; fix adds surface → rejected |
| E3 | `switchMode('remote')` leaves no adapters | false | nothing calls it; spec Never excludes entering remote |
| B4 | Stores not re-hydrated on mode switch | false | no runtime switch in this story (story 40 must re-hydrate or reload) |
| E4 | versionchange in `unknown` drops the memory adapters | low | the storage notice already dims and asks for a reload, as for guests → rejected |
| E5/B8 | v3 upgrade spreads unchecked `device` values | low | v2 writes were validated; a malformed row already failed Settings validation before → rejected |
| E6 | App.tsx/main.tsx (composition root) are not layer-checked | low | pre-existing convention in `eslint.config.js`; fix needs new root element policy → rejected |
| B5 | Features may import `data.repos()` | low | ports, not adapters or the handle; only feature tests use it → rejected |
| B7 | A thrown read in save-run abandons the save | false | Dexie repos catch and map reads to `storage.blocked`/`storage.version`, never throw |
| B11 | storage.test.tsx copies SCHEMA_V1/V3 by hand | low | the lint boundary forbids the import from app/storage; drift would fail tests → rejected |
| B12 | "older build refuses v3" test re-implements the check | low | an old build cannot run in-process; the refusal arithmetic is the shipped rule → rejected |

## Design Notes

`app/data` exposes `data.repos()` (the current `AdapterSet`) and `data.run(op)`, which stamps the epoch and maps a stale result to `auth.sessionChanged`. Stores call `data.run((r) => r.profiles.put(p))`. The memory adapter is plain Maps implementing the same ports, so `unknown` reuses every store unchanged. The device-settings store reads and writes through `DeviceSettingsRepo` in every mode.

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, unit tests, build and bundle check all pass
- `npm run e2e` -- expected: all Playwright specs pass
