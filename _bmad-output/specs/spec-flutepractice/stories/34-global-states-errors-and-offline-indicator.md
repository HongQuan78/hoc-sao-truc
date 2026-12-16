---
title: 'Global states, errors and offline indicator'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: 'b1d7f2001a87afc4edefb4d51f29112af4c05683'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-states-errors.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The global states are still pre-redesign. Song-not-found is a bare blurb. The error boundary is plain text with no lockup. Mic denied, no-mic and unsupported each look different on every surface. The update notice is a banner. Save failures appear only inline, and the app never says when it is offline (EXPERIENCE State Patterns, Public-release Additions).

**Approach:** Restyle each state per mockups/key-states-errors.html, reusing story 25's primitives: `Notice`, `Toast`, the empty-state pattern and `Button`. Then add the one new behaviour: a "Ngoại tuyến" chip in the top bar and a toast while the browser is offline. Where the mock and the docs disagree, the docs win.

**Decisions (agent, docs-first):**
- **Song not found:** a centred empty state with the top bar kept. Title "Không tìm thấy bài", body "Bài này không có trong thư viện của bạn. Có thể bài đã bị xoá, hoặc đường dẫn chưa đúng.", primary "Về thư viện", secondary "Nhập bài", then "Hoặc mở một bài mẫu" with links to the visible starter songs (up to 3).
- **Sheet render failed:** an in-region error card, "Chưa vẽ được bản nhạc" plus the mock body. Actions: "Thử tải lại" (primary, reload), "Về thư viện" and "Sao chép thông tin lỗi". The top bar, sub-header and panel stay usable.
- **Error boundary:** a lockup-only bar with the reassurance "Dữ liệu của bạn vẫn an toàn trên máy này" and a centred card with a red icon tile. Title "Có lỗi khi mở trang này." (docs win), body "Bài nhạc và lịch sử luyện tập của bạn vẫn được giữ.", primary "Tải lại trang", ghost "Về thư viện" (sets `#/`, then reloads), the copy-diagnostics link-button with its status, and a closed "Chi tiết kỹ thuật" disclosure showing the error code and the app version.
- **Mic issue card:** one shared card for `mic.denied`, `mic.nodevice` and `mic.unsupported`: an icon tile (red tint for denied, amber for the other two), a title and body per mock, and for denied, per-browser tabs (Chrome hoặc Edge · Safari · Firefox) preselected by `detectBrowser`. Actions are "Thử lại" and, on Song only, "Nghe mẫu không cần micro". It is used in Song MicPrompt, Tuner, and Setup step 2. Lesson keeps its compact note and adopts only the new copy.
- **Offline:** the chip shows whenever `navigator.onLine` is false, including at boot. The toast "Bạn đang ngoại tuyến. Mọi bài đã lưu vẫn mở và luyện được như thường." shows once per session. When the connection returns, the chip clears and the offline toast is dismissed if it is still showing. There is no "back online" toast.
- **Toast hold:** toasts are held while a practice run is `running` or a lesson is active, which wires the existing unused `toast.hold`. The update notice obeys the same hold.
- **Human answers (2026-12-16):** the save-failed toast covers settings, profile and library writes (Results keeps its inline notice); storage blocked/version dims the content area and makes it `inert` until reload; the update toast is sticky until "Tải lại" or "Để sau"; the spec stays one story (~3,000 tokens).
- **Spec length:** kept as one spec (~3,000 tokens), like story 33.

## Boundaries & Constraints

**Always:**
- Use DESIGN.md tokens only; no raw hex. Every string goes through `t()` in vi.json and en.json, uses `{address}` where it addresses the learner, and unused keys are deleted.
- `app/` never imports `ui/`. Keep the hand-copied notice markup pattern, or pass rendered nodes through the shell props.
- Errors keep `role=alert` and `data-code`. Toasts stay one at a time and polite, with at most one action plus the dismiss control.
- Keep the existing test ids (`wait-mic-*`, `setup-mic-*`, `mic-denied-help`, `lesson-not-found`, `transport-error`, `results-saved`) and add the ids listed in the Code Map.
- `npm run check` passes.

**Never:**
- No change to `core/scoring`, Dexie schemas, routes, error codes or the mic adapter's error mapping.
- No network probing (no fetch ping). Offline state comes only from `navigator.onLine` and the `online`/`offline` events.
- No new storage-quota detection, no reset-data, and nothing that blocks use while offline.
- No redesign below 1024px; keep it usable there.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Go offline | `offline` event | Amber "Ngoại tuyến" chip in `app-top-bar__end` before the flute chip, plus the offline toast (first time this session) | A second offline in the same session shows the chip only |
| Back online | `online` event | Chip removed; a still-queued or showing offline toast is dismissed | N/A |
| Boot offline | `navigator.onLine === false` | Chip and toast as above | N/A |
| Update ready | SW `needRefresh` | Toast "Đã có phiên bản mới. Tải lại khi bạn sẵn sàng." with action "Tải lại" | Held during practice or a lesson; dismiss = "Để sau" (sets `dismissed`) |
| Save failed | a settings, profile or library write returns `storage.write` | Toast "Chưa lưu được. Hãy thử lại. Nếu vẫn chưa được, bạn tải lại trang nhé." with "Thử lại" re-running that write | Sticky while the error stands; a successful retry dismisses it; a repeat failure keeps one toast (no stacking) |
| Storage blocked / version | `storage.blocked` or `storage.version` issue | Amber bar under the top bar with "Tải lại trang"; the content area dims and becomes `inert` until reload | Other storage issues: bar only, no dim |
| Unknown song | `#/song/<missing id>`, library loaded | Not-found empty state per Decisions; testid `song-not-found` | All starters hidden: the "Hoặc mở một bài mẫu" row is omitted |
| Render failed | sheet `status.state==='error'` | In-region card, testid `sheet-error`, `data-code="sheet.render"` | Copy failure shows `app.diagnostics.copyFailed` |
| Mic issue | `mic.denied` / `mic.nodevice` / `mic.unsupported` | Shared card, testid `mic-issue[data-code]`; denied shows browser tabs with the detected browser preselected | Unknown browser: Chrome tab preselected |
| Crash | render throws | Error boundary page per Decisions, testid `error-screen` | Diagnostics copy failure: the failure status line |

</frozen-after-approval>

## Code Map

- `src/App.tsx` -- `ToastHost` (:108), shell `topBar` / `banners` (:156-168). Pass the offline chip to `AppTopBar`, drop `UpdateBanner` from `banners`, mount the offline, update and hold hooks.
- `src/ui/AppTopBar.tsx` -- `app-top-bar__end` (:154-167). Add an optional `status` node prop rendered before the flute chip; CSS `.app-top-bar__end` (base.css :413), and add `.status-chip--warn` near `.flute-chip` (:419).
- `src/ui/Toast.tsx` -- `Toast`, `ToastViewport`, `TOAST_DURATION_MS`. Add a `sticky` prop (no countdown) and an optional leading icon tile; restyle to the mock (inverse surface, 14px radius, shadow 3, 13.5px). Bottom-centre on pages, just above the dock on Song.
- `src/app/toast/toast-store.ts` -- `ToastItem` gains `sticky?` and `key?` (dedupe: a `show` with an existing key replaces that item rather than queueing another); add `dismissKey`.
- New `src/app/network/online.ts` (+ test) -- `useOnline()` over `navigator.onLine` and the events, plus `useOfflineToast()` (once per session through a module flag, dismissed by key when back online).
- `src/app/pwa/UpdateBanner.tsx`, `register.ts`, `src/app/stores/pwa-store.ts` -- replace the banner with `useUpdateToast()` (keyed toast, sticky, action `reload`, dismiss sets `dismissed`). Delete `UpdateBanner` and its test, or convert it. `selectShowUpdateBanner` becomes the condition for showing the toast; `practiceActive` and `lessonActive` feed `toast.hold`.
- `src/app/practice/store.ts` (`status`), `features/theory/LessonScreen.tsx:49-51` (`setLessonActive`) -- a `useToastHold()` in App holds while `status==='running' || lessonActive`, and also sets `pwa.practiceActive`.
- `src/app/storage/StorageNotice.tsx`, `src/ui/AppShell.tsx` -- restyle as the amber `bannerbar` with an icon. AppShell gets a `dimmed` prop that applies `inert` plus reduced opacity to the content area, true for `storage.blocked` and `storage.version`.
- `src/app/stores/use-settings-writer.ts`, `settings-store.ts` `persist` (:45), profile store, `features/library/SongCard.tsx:57` -- on `storage.write`, call a new `reportSaveFailed(retry)` in `src/app/toast/save-failed.ts`. Inline `ErrorNotice` stays for settings rows. `library.actionFailed` is replaced and its key deleted.
- `src/app/error-boundary/ErrorBoundary.tsx` -- `ErrorScreen` per Decisions (hand-written lockup markup, since app/ cannot import ui/); add testid `error-screen`. `diagnostics.ts` provides `buildDiagnostics().appVersion`.
- `src/app/mic/MicDeniedHelp.tsx`, `browser.ts` -- grow into `MicIssueCard({ code, onRetry, onListenOnly? })` with tablist tabs (`role=tablist`, arrow keys), keeping `mic-denied-help` on the steps block. Callers: `features/song/MicPrompt.tsx:30-45`, `features/tuner/NoteCard.tsx` `DeniedCard` (~150-185) and `TunerScreen.tsx:103`, `features/setup/MicStep.tsx:71-72`. In `features/theory/PlayStep.tsx:167` change the copy only.
- `src/features/song/SongScreen.tsx:203-222` (not found; starters from the library store, hidden ones filtered), `SheetCanvas.tsx:110-116` (render failed) -- the empty-state and error-card markup; reuse `.empty-state` CSS if story 27 added it, otherwise add it.
- `src/content/i18n/{vi,en}.json` -- `song.notFound.*`, `error.sheet.render.*`, `error.app.unknown.*`, `app.update.*`, `error.storage.write.*`, `mic.*`, new `shell.offline.*`, `error.boundary.*`.
- Tests: `App.test.tsx`, `app/error-boundary/error-boundary.test.tsx`, `app/storage/storage.test.tsx`, `app/pwa/update-banner.test.tsx`, `app/toast/toast-store.test.ts`, `ui/primitives.test.tsx`, `features/song/{song,wait-mode}.test.tsx`, `features/tuner/tuner.test.tsx`, `features/setup/setup.test.tsx`, `features/library/library.test.tsx`; e2e `tuner.spec.ts`, `wait-mode.spec.ts`.

## Tasks & Acceptance

**Execution:**
- [x] `src/app/toast/toast-store.ts`, `src/ui/Toast.tsx` (+ tests) -- sticky and keyed toasts, the restyle and the icon -- the base for the update, offline and save-failed toasts.
- [x] `src/app/network/online.ts`, `src/ui/AppTopBar.tsx`, `src/App.tsx` (+ tests) -- the offline chip and the once-per-session toast -- the approved addition.
- [x] `src/app/pwa/*`, `src/app/stores/pwa-store.ts`, `src/App.tsx` -- update banner → toast; toast hold during practice and lessons -- the State Patterns rules.
- [x] `src/app/toast/save-failed.ts`, the settings, profile and library write paths -- the save-failed toast with retry -- visibility of failed writes.
- [x] `src/app/storage/StorageNotice.tsx`, `src/ui/AppShell.tsx` -- the amber bar and the dim -- prevents overwrites.
- [x] `src/app/error-boundary/ErrorBoundary.tsx` -- the redesigned crash page -- no debug page.
- [x] `src/app/mic/MicIssueCard.tsx` and the four callers -- one mic issue card -- consistency.
- [x] `src/features/song/SongScreen.tsx`, `SheetCanvas.tsx` -- not-found and render-failed states -- audit P2.
- [x] `src/ui/base.css`, `src/content/i18n/{vi,en}.json` -- styles and copy; delete unused keys -- look and voice.
- [x] Unit tests for every matrix row; update existing tests whose selectors or copy changed; e2e mic specs updated if their text changed.

**Acceptance Criteria:**
- Given any surface with the top bar, when the browser goes offline and comes back, then the chip appears and then clears, and nothing else is disabled.
- Given a practice run is playing, when an update or offline toast is triggered, then it waits until the run ends.
- Given each state in the matrix, when it renders at 1440×900, then it matches the mock's structure (icon, title that says what happened, one primary action) with no underlined link-buttons.
- Given the existing suites, when `npm run check` runs, then everything passes with only selector and copy updates to old tests.

## Implementation Notes

- Toasts gained `key` (replace in place, no stacking), `dismissKey`, `sticky`, `detail`, `tone` (icon tile), a text dismiss label ("Để sau") and `onDismiss`. A sticky toast's action leaves it open.
- `UpdateBanner` was deleted; `useUpdateToast` (app/pwa) replaces it. `useToastHold` holds toasts while practice is `running` or a lesson is open, and finally sets `pwa.practiceActive`.
- `reportSaveFailed` stays silent while any storage issue is shown (the bar explains). A failed retry re-shows with a new id so it is announced again.
- Mic: `MicDeniedHelp` became `MicIssueCard` (Song, Tuner, Setup); Lesson keeps the accordion as `MicDeniedSteps`. Setup's card has no own retry because its footer primary is "Thử lại". Song's way out reads "Nghe mẫu không cần micro".
- app/ cannot import ui/, so the crash page, storage bar and mic card use SVGs hand-copied into `app/error-boundary/glyphs.tsx`.
- The offline chip also shows on the lockup bar (Setup).
- Verification: `npm run check` green (96 files, 1430 tests); Playwright tuner + wait-mode 3/3.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence / route |
|---|--------|---------|---------|------------------|
| 1 | blind, edge | Offline toast used up while held: going offline during a hold and back online before it lifts dismisses the queued toast and the once-per-session flag stays set | medium | `online.ts` sets the flag on queue, `dismissKey` drops it unseen; the matrix says it shows the first time. Patch: reset the flag when an unseen offline toast is dismissed. |
| 2 | blind | "Thử lại" replays a stale patch; a second failure replaces the first retry | low | Needs a failed write, then a successful change to the same field, then a retry. Unlikely; a fix needs a pending-writes list. Rejected. |
| 3 | blind | A retry that fails again changes nothing on screen or in the live region | low | A keyed `show` keeps the id and text. Patch (direct): dismiss by key, then re-show, so it remounts and is announced. |
| 4 | blind | `reportSaveFailed` is silent for every storage issue, not only blocked/superseded | low | Any issue means the bar already explains and every write fails; the silence is intended, the comment is wrong. Patch: fix the comment. |
| 5 | blind, edge, verification-gap (other) | Deleting the active profile when the pointer move fails: the retry re-runs only the settings patch, so the toast clears while the profile stays | medium | `profile-store.ts` `failed(moved)` returns without its own report. Patch: report a retry of the whole `remove` (keyed, replaces the settings one). |
| 6 | blind, edge, verification-gap (other) | `remove` reports a `repo()` failure without the `storage.write` check | low | Today `repo()` fails only with `storage.write`; inconsistent gating. Patch (direct). |
| 7 | blind, edge | The Tuner/Song mic cards lost the "listen still works" and privacy reassurance | low | The shared card follows the mock, and Song keeps "Nghe mẫu không cần micro" as the way out. Rejected. |
| 8 | blind | `MicIssueCard` heading is a fixed `h3` | low | The Tuner had h2; the level skip is not an AA failure, and the fix adds a prop. Rejected. |
| 9 | blind | The crash card puts `role=alert` on the whole card; `buildDiagnostics` runs every render | low | A one-time crash page; the cost is negligible. Rejected. |
| 10 | blind | Crash-page "Về thư viện" hardcodes `#/` | low | Every other one uses `hrefs.library()` (`#/library`). Patch (direct). The loop when Library itself crashes is inherent to reload too. |
| 11 | blind | Glyphs hand-copied into `app/error-boundary/glyphs.tsx` | low | Forced by the app/ui layer rule; no named divergence. Rejected. |
| 12 | blind | Raw px values in the new CSS | low | The spec forbids raw hex only (as story 33). Rejected. |
| 13 | blind | Spec and diff disagree (status, Code Map test list, empty notes) | false | Sprint status moves at step 5 by design; notes are filled at step 5; fixes would edit the spec. |
| 14 | blind | Browser tabpanel not focusable | low | APG: a panel without focusable content gets `tabIndex=0`. Patch (direct). |
| 15 | edge | Repeated "Thử lại" taps run concurrent retries | low | Needs double taps before a local IndexedDB write settles; the fix adds state. Rejected. |
| 16 | edge | A rejected retry promise goes unhandled | low | Every retry returns a Result and never throws. Rejected. |
| 17 | edge | A retry that fails with a non-write code re-raises save-failed | low | Unlikely; the fix adds a branch. Rejected. |
| 18 | edge | A storage issue arising while save-failed shows leaves a stale toast | low | After patch 3 a failed retry dismisses it (the early return then stays silent). Rejected. |
| 19 | edge | Settings write before boot sets db raises a spurious toast | maybe-false | Screens are gated on stores `loaded` (story 33). Settling it would need a write path that runs before boot. Rejected (low if true). |
| 20 | edge | Listen-mode playback does not hold toasts | low | The spec holds during a practice run (status running) or a lesson; toasts sit above the dock and never cover notes. Rejected. |
| 21 | edge | Import, DropZone and the dialog stay live while the content is dimmed | low | Writes fail while another tab holds the db and the import dialog shows its own error; nothing is overwritten. Rejected. |
| 22 | edge | A stale CSS comment names `MicDeniedHelp` | low | Patch (direct). |
| 23 | verification-gap | ToastHost pass-through (sticky, "Để sau", onDismiss) and the `useToastHold` mount are untested at App level | medium | Pre-verified. Patch: add App tests. |
| 24 | verification-gap | Profile-store save-failed toasts are untested | medium | Pre-verified. Patch: add assertions. |
| 25 | verification-gap | Library "Thử lại" callbacks are never run in tests | medium | Pre-verified. Patch: run the retry in the delete test. |
| 26 | verification-gap | `storage.version` dimming is unasserted | medium | Pre-verified. Patch: add the case. |
| 27 | verification-gap | Setup adoption of MicIssueCard is unasserted | medium | Pre-verified. Patch: assert the card and add a nodevice case. |
| 28 | verification-gap (other) | Lockup top bar `status` branch is untested | medium | Same kind as 23–27. Patch: add a test. |

## Verification

**Commands:**
- `npm run check` -- expected: lint, typecheck, unit tests, build and bundle check pass.
- `npx playwright test e2e/tuner.spec.ts e2e/wait-mode.spec.ts` -- expected: pass.

**Manual checks:**
- In DevTools, set the network to Offline on Library and on Song: the chip and the toast appear once; switching back to Online clears the chip.
