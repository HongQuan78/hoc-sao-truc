---
title: 'End-to-end success-signal check'
type: 'chore'
created: '2026-12-04'
status: 'done'
baseline_commit: '4f8b35bc2425dc8075c0555e3239eb2bb62b1ec9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/SPEC.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Each capability has its own tests, but nothing proves the SPEC success signal end to end: a learner with a sáo Rê and no help goes first-run setup → a starter song in Wait mode (names and live feedback) → Results → one-tap "Luyện lại" on the most-missed bar, then repeats it with the network off (CAP-14). Today every e2e spec seeds IndexedDB and blocks the service worker, so setup and offline are never exercised together, and the phone layout has never run the flow.

**Approach:** Add one Playwright spec that walks the whole success signal from an empty profile, with the service worker allowed, then goes offline, reloads, and repeats the song → Results → drill loop. It runs twice: desktop Chrome and an emulated Android phone (Playwright `Pixel 7`, touch). It also checks the PWA is installable (manifest + active SW). Write a short manual checklist for desktop Chrome and a real Android phone (Chrome install included). Fix any blocking gap the automated runs find within this story.

## Decisions (human, 2026-12-04)

- Target platforms are the website (desktop Chrome) and Android Chrome. iOS/iPad Safari is out of scope: no iOS install hint, no iPad check. The SPEC success signal is updated to say so.
- JSON export and import of library and history stays out of the MVP (the human delegated with "do your best"; Chrome evicts only under storage pressure and the app already requests persistent storage). Logged in deferred-work.md; the SPEC open question is closed.
- The real-device check uses the Cloudflare Pages preview URL (trusted certificate; Chrome won't register a service worker over the self-signed dev cert).

## Boundaries & Constraints

**Always:** The spec drives the real UI only (no IndexedDB seeding, no route deep links after the first `goto('/')`). Setup's test note is sung by Chromium's fake-mic WAV (its in-tune A4 is in range for Rê); Wait mode uses `window.__fakePitch` as the other specs do. Offline is `context.setOffline(true)` after the service worker controls the page. No `pageerror` across the run. The phone run uses taps and the bottom bar, not keyboard shortcuts.

**Never:** No Dexie version bump. Don't change the existing specs' `serviceWorkers: 'block'` default or run them on the phone project; only the new file opts in to both. Don't fix unrelated deferred-work entries (theme flash, sheet zoom, latency calibration) here.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First load, empty storage | `goto('/')` | Setup opens at step 1; Rê, 6 holes → step 2 mic → step 3 hears A4 → "Xong" → Library | Test fails naming the step |
| Online run | Trống cơm, Chờ, one wrong note then right to the end | Names under notes, live colours, Results sheet, "Luyện lại ô nhịp …" sets the loop | — |
| Offline repeat | SW controls page, `setOffline(true)`, reload | Library, song, Wait mode, Results and drill loop all work; history shows 2 runs | Any failed request while offline fails the test |
| SW not yet active | Offline before `navigator.serviceWorker.ready` | Never happens: the spec awaits `ready` and a controller first | — |

</frozen-after-approval>

## Code Map

- `playwright.config.ts` -- single `chromium-fake-mic` project, `serviceWorkers: 'block'` default, fake-mic WAV `%noloop`, e2e build via `vite build --mode e2e`.
- `e2e/wait-mode.spec.ts` -- reuse `playNote`/`target`/`cursorKey` helpers and the Results → "Luyện lại" assertions; copy, don't import (e2e files are standalone).
- `scripts/gen-pitch-wav.mjs` -- WAV plan: 1.5 s silence, then A4 (pure) first; enough for setup's test note.
- `src/features/setup/SetupScreen.tsx`, `TestNoteStep.tsx` -- testids `setup`, `setup-success`, `setup-done`, `setup-skip`; step via `data-step`.
- `src/app/practice/index.ts:43-59` -- e2e-mode fake mic installs `window.__fakePitch` with `target()`.
- `vite.config.ts` -- `PRECACHE_GLOBS`; song and lesson JSON become hashed JS chunks matched by `**/*.js` (confirmed in `dist/sw.js`).
- `src/app/pwa/register.ts` -- prompt-mode SW registration (`immediate: true`).
- `README.md` -- "Hosting: Cloudflare Pages" and preview sections; link the checklist here.

## Tasks & Acceptance

**Execution:**
- [x] `playwright.config.ts` -- add an `android-chrome` project (`devices['Pixel 7']` + the fake-mic launch args) with `testMatch` only `success-signal.spec.ts`; the desktop project keeps every spec.
- [x] `e2e/success-signal.spec.ts` -- new; `test.use({ serviceWorkers: 'allow' })`; walk the matrix rows in one test, collecting `pageerror` and failed requests; assert the manifest has a name, `display: standalone` and 192/512 icons.
- [x] `docs/success-signal-checklist.md` -- new; numbered manual steps for desktop Chrome and a real Android phone with Chrome: setup with a real sáo Rê, song, Results, drill, install (address-bar install icon / Android "Install app"), network off (DevTools Offline / airplane mode), repeat from the installed app; a pass/fail line per step, device and date.
- [x] `README.md` -- link the checklist from the preview section.
- [x] Any file the automated runs show broken -- minimal fix plus a unit test where one fits. (None found: both runs passed without app changes.)
- [x] `_bmad-output/specs/spec-flutepractice/SPEC.md` -- success signal names desktop Chrome and Android Chrome; close the JSON export question with the decision.
- [x] `_bmad-output/implementation-artifacts/deferred-work.md` -- append the JSON export/import entry.

**Acceptance Criteria:**
- Given an empty browser profile, when `npx playwright test e2e/success-signal.spec.ts` runs, then it passes on both projects with no page errors and no failed requests while offline.
- Given the whole suite, when `npm run check` and `npm run e2e` run, then both pass.
- Given the checklist, when the human runs it on both platforms, then every step is marked pass or has a follow-up fix.

## Implementation Notes

- No app code changed: both automated runs passed without fixes. After "Luyện lại" the learner taps play again; on the phone the A–B button is in the "⋯" sheet. A looping drill saves each finished pass as an "Ô N" history entry, so history shows 2 "Cả bài" runs plus drill entries.
- Verification 2026-12-04: `npm run check` passes (1001 unit tests; one intermittent unit failure in the first run did not recur in 3 re-runs; no src changes in this story); `npm run e2e` 11/11 pass, incl. success-signal on chromium-fake-mic and android-chrome.

## Spec Change Log

## Review Triage Log

| # | Finding | Verdict | Route | Evidence |
|---|---------|---------|-------|----------|
| 1 | SPEC Constraints still list Safari 16+ on iOS | medium | patch | SPEC.md:72 contradicts the frozen decision that iOS/iPad is not a target. |
| 2 | Checklist step 9 expects "Đang lặp ô nhịp N", which is not visible | medium | patch | vi.json:610 visible label is "Lặp ô {a}–{b}"; :611 is the aria-label only. |
| 3 | Drill loop is shown as set, never as looping | medium | patch | spec plays one note after "Luyện lại" and only checks the cursor moved. |
| 4 | Offline reload aborts in-flight requests (`net::ERR_ABORTED`) and counts them | low | patch | `requestfailed` records every failure while `offline`; a one-line filter fixes it. |
| 5 | Checklist: DevTools Offline from the wrong window, no SW-control reload, no desktop nav step, no mic-permission row for the installed app | low | patch | Real wording gaps; direct doc edits. |
| 6 | "A name under every note" asserted with `.some` | low | reject | Same check as e2e/settings.spec.ts:114; per-note counting adds complexity; checklist step 6 covers it manually. |
| 7 | Installability check weak (no CDP installability errors, maskable icon, start_url) | low | reject | Spec asks manifest + active SW only; extra checks add complexity for a rarely changing manifest. |
| 8 | Listeners on page miss service-worker requests | false | reject | Precache hits surface as page responses; context-level listeners would add the expected offline sw.js update-check failure as noise. |
| 9 | Story evidence sections empty | false | reject | Status is in-review, notes are written at step 5; fix would edit this spec. |
| 10 | Setup never asserts 6 lỗ | low | reject | 6 is the default and setup.test.tsx covers saving; Tiếp needs a tông choice (FluteStep.tsx:20,85). |
| 11 | No check that `storage.persisted()` is true | low | reject | Assumption behind a deferral, not this story's behaviour. |
| 12 | Edge: `target()` null → `null + 1` | low | reject | Fails loudly (Results never opens → timeout); guard adds branches. |
| 13 | Edge: manifest sizes as one space-separated entry | false | reject | The manifest is ours (vite.config.ts), one size per icon. |
| 14 | Edge claim: "any failed request" overstates coverage | low | reject | Same root as #8; page-level failures are what a learner sees. |
| 15 | Verification-gap: none; other findings = #6 and #3 | — | — | Duplicates of #6 and #3. |

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, unit tests, build and bundle check pass.
- `npm run e2e` -- expected: all specs pass, including `success-signal.spec.ts` on both projects.

**Manual checks:**
- The human runs `docs/success-signal-checklist.md` on desktop Chrome and on an Android phone with Chrome, on the preview URL.
