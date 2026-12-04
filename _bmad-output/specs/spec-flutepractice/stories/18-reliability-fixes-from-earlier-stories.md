---
title: 'Reliability fixes from earlier stories'
type: 'bugfix'
created: '2026-12-04'
status: 'done'
baseline_commit: 'e8b7fb8189715dfa86c546aeabc28437e911a730'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Three deferred defects from stories 12 and 15. (1) After a reload, the stored theme and Chữ lớn appear only once IndexedDB hydrates the Settings, so the page flashes the default theme and type ramp first. (2) `lesson-audio` caches its Tone voices and clock against the first AudioContext; if the engine ever replaces the context, lessons would schedule on a dead context. (3) `src/App.test.tsx` "a song deep link hides the nav…" times out in some full-suite runs while the lazy Song screen still shows "Đang tải…".

**Approach:**
- Keep a non-authoritative paint hint of `theme` and `largeText` in localStorage, written whenever the hydrated Settings change. A small classic script in `<head>` applies it before first paint. Until hydration, the app does not touch `data-theme` / `data-text`.
- `lesson-audio` remembers which context its voices and clock belong to. A different context from `startOutput` disposes the old voices and builds new ones.
- Make the deep-link test independent of how long the cold lazy import takes.

## Boundaries & Constraints

**Always:** IndexedDB stays the source of truth (AD-8). The hint is only a paint cache, never read back into the store. A missing, malformed or blocked localStorage falls back to today's behaviour without an error. The head script is an external same-origin file, because the CSP in `public/_headers` forbids inline script. It is precached by the existing `**/*.js` glob.

**Never:** No inline `<script>`, and no CSP change. No render gate that blanks the app until settings load. Do not change the engine's context lifecycle or the transport's voices. Do not mirror language or any other setting. Do not raise the global Vitest timeout.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Stored dark + large | hint `{theme:'dark',largeText:true}` | `<html data-theme="dark" data-text="large">` before the app module runs | N/A |
| Stored system | hint `{theme:'system'}`, OS dark | `data-theme="dark"`; after hydration `useDocumentSync` keeps following the OS | N/A |
| No hint (first visit) | localStorage empty | Same as today: system theme, normal text | N/A |
| Bad hint | non-JSON or unknown theme value | Ignored, defaults apply | try/catch, silent |
| localStorage throws | private mode or disabled | The page still boots; nothing is mirrored | try/catch, silent |
| Context replaced | `startOutput` resolves a different ctx than the voices were built on | Old voices disposed, new voices built on the new ctx, `now()` reads the new ctx | voice creation failure → Err as today |

</frozen-after-approval>

## Code Map

- `index.html` -- add `<script src="/theme-boot.js"></script>` (classic, blocking) in `<head>` before the module script.
- `public/_headers` -- CSP `script-src 'self'`: an external file is allowed and an inline one is not. Read it, do not edit it.
- `src/main.tsx:15` -- `applyTheme(DEFAULT...)` runs before hydration and would overwrite the hint with `system`. Remove it or skip it before hydration.
- `src/app/theme/theme.ts` -- `useDocumentSync` effects run with DEFAULT_SETTINGS before `loaded`, which would also undo the hint. Gate the theme and largeText effects on `useSettingsStore(s => s.loaded)`, and write the hint there. `resolveTheme` / `applyTheme` / `applyLargeText` are reused unchanged. The language effect is unchanged.
- `src/app/stores/settings-store.ts` -- `loaded` flag. Do not change it.
- `src/app/theory/lesson-audio.ts` -- module state `voices`, `loading`, `ctxTime`, and `loadVoices()`. The cached branch returns voices without checking the ctx.
- `src/app/theory/lesson-audio.test.ts` -- mocks `engine.startOutput` / `createVoices`. Extend it with a second ctx.
- `src/adapters/audio/voices.ts` -- `Voices.dispose()` exists.
- `src/app/audio-engine/engine.ts:123` -- `ensureContext` only makes a new ctx when the old one is `closed`. No app code closes it, so this is defensive.
- `src/App.tsx:17-26` -- lazy screens; `src/App.test.tsx:21` -- the flaky test.
- `e2e/settings.spec.ts:58-80` -- the existing reload test for Đêm + Chữ lớn.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/theme/paint-hint.ts` -- export `PAINT_HINT_KEY`, `writePaintHint({theme, largeText})` and `readPaintHint()`, each try/catch-safe. They validate against `THEME_SETTINGS` (or equivalent).
- [x] `public/theme-boot.js` -- a plain ES5 IIFE that reads the key, validates it, resolves `system` via matchMedia, and sets `data-theme` / `data-text`. Its comment names `paint-hint.ts` as the source of the key and shape.
- [x] `index.html` -- load it in `<head>`.
- [x] `src/app/theme/theme.ts` -- before `loaded`, skip the theme and largeText effects. After it, apply them and call `writePaintHint`.
- [x] `src/main.tsx` -- drop the pre-hydration `applyTheme(defaults)` call, so the head script is what sets the first paint.
- [x] `src/app/theme/theme.test.ts` + a new `src/app/theme/theme-boot.test.ts` -- unit-test the hint round-trip, the bad and throwing cases, the gating before `loaded`, and the boot script (evaluated in jsdom) for each matrix row.
- [x] `src/app/theory/lesson-audio.ts` -- track `voicesCtx`. When a resolved ctx differs, `dispose()` the old voices, reset them, and rebuild; set `ctxTime` from the current ctx.
- [x] `src/app/theory/lesson-audio.test.ts` -- with a second ctx, voices are rebuilt, the old ones disposed, and notes scheduled from the new `currentTime`.
- [x] `src/App.test.tsx` -- fix the deep-link flake per the Design Notes.
- [x] `e2e/settings.spec.ts` -- after setting Đêm + Chữ lớn, reload with the app's JS bundle requests aborted (except `theme-boot.js`). `<html>` still has `data-theme="dark"` and `data-text="large"`.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- annotate the three entries as resolved by story 18.

**Acceptance Criteria:**
- Given stored Đêm + Chữ lớn, when the page reloads, then the first paint already uses the dark theme and the large ramp, with no switch after hydration.
- Given a hydration that yields defaults (DB failure), when it completes, then the hint is rewritten to the defaults and the page shows them.
- Given the full Vitest suite run 5 times, when it finishes, then the deep-link test passes every time.

## Implementation Notes

- Added `THEME_SETTINGS` to `src/core/schemas/settings.ts`, which now derives `ThemeSetting`. The settings validator and `readPaintHint` both use it.
- `public/theme-boot.js` carries an eslint-disable for `no-unused-vars`, because ES5 has no optional catch binding.
- `lesson-audio` dropped the separate cached-voices shortcut. Every call goes through the one load path, which compares contexts. A `startOutput` failure is now recorded even when voices were already loaded.
- Verification by the implementer: `npm run check` green, `e2e/settings.spec.ts` 4/4, and full `npx vitest run` ×5 with 1062/1062 passing every run. The flake never reproduced before or after the fix (3 baseline runs + 5 runs).

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence / route |
|---|-------|---------|---------|------------------|
| 1 | verification-gap | No gaps found | — | Every behaviour change has a test that would fail if it broke. |
| 2 | edge-case | `lesson-audio.ts:90` A second gesture while `loading` is in flight joins it and discards its own `startOutput` result | low | Both calls hit the same engine within milliseconds, so they get the same ctx or the same error. A guard adds a recursive branch. Rejected (unlikely, adds complexity). |
| 3 | edge-case + blind | Before hydration, a `system` hint does not follow an OS light/dark flip (the old code attached the listener at mount) | low | Real only while IndexedDB stays blocked or slow and the OS flips during that window. A fix needs a pre-hydration listener branch. Rejected (unlikely, adds complexity). The after-hydration half of the blind finding is false: `useDocumentSync` calls `applyTheme(system)`, which subscribes, and the existing `applyTheme` tests cover that. |
| 4 | edge-case | `/theme-boot.js` has no Cache-Control rule in `public/_headers`, so it could be served stale | false | Cloudflare Pages sends `public, max-age=0, must-revalidate` for paths without a rule (as for `/favicon.svg`), and the service worker precache revisions it with each build. |
| 5 | edge-case + blind | The new `lesson-audio` tests depend on test order and leak `h.ctx` | low | Run alone or with `.only`, `old` is undefined; later tests run on `currentTime` 50. Direct test fix: patch. |
| 6 | blind | With the `main.tsx` pre-hydration `applyTheme` gone, a failed `theme-boot.js` leaves no `data-theme`, so a dark-OS `system` user flashes light | low | The script ships, and is precached, in the same build as the `index.html` that references it, and its throwing code is inside try/catch. A 404 needs a broken deploy. A guard in `main.tsx` adds a branch. Rejected. |
| 7 | blind | A throwing `voices.dispose()` could jam lesson-audio for good | false | `voices.ts:187-196` dispose catches its own error and sets `disposed` first. |
| 8 | blind | Nothing checks that `theme-boot.js` stays in step with `THEME_SETTINGS` / `resolveTheme` | low | A theme added later would be dropped on first paint, and only the boot tests would catch it. Add a loop test: patch. |
| 9 | blind | The flake was never reproduced, and the ×5 runs are not recorded | low | The fix would edit this build's spec. Rejected; the result is recorded under Implementation Notes for the record. |
| 10 | blind | Only the Song chunk is warmed; other lazy screens could flake | low | The other `App.test` screens take about 350 ms in isolation, far below 1 s, and only Song pulls in OSMD. Rejected (unlikely). |
| 11 | blind | The deferred-work `resolved:` line for lesson-audio doesn't settle the original maybe-false question | low | A direct text correction: patch. |
| 12 | blind | The e2e only covers dark + large and does not check "no switch after hydration" | low | The no-switch half is unit-tested through `useDocumentSync` gating and hydration. More e2e cases add test surface for unlikely regressions. Rejected. |
| 13 | blind | The e2e header comment has a clause spliced into an over-long line | low | A direct correction: patch. |

## Design Notes

Flaky test cause, measured 2026-12-04: three full-suite runs all passed (1043/1043). Alone, the deep-link test takes 850 ms, almost all of it the cold first `import('./features/song/SongScreen')` behind `React.lazy`. `findByRole` gives up at 1000 ms, so a loaded full-suite run tips it over. Fix: in a `beforeAll` (30 s hook timeout), warm the chunk with `await import('./features/song/SongScreen')`, so the lazy import resolves from the module cache. Also give that one `findByRole` an explicit `{ timeout: 5000 }` as a second margin.

Paint hint vs AD-8: AD-8 governs persisted data. The hint is a disposable display cache derived from the store, never read by app code. Losing it only brings back today's flash.

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, tests, build and bundle check all pass.
- `npx playwright test e2e/settings.spec.ts` -- expected: pass, including the new no-JS reload check.
- Full `npx vitest run` ×5 -- expected: 0 failures.
