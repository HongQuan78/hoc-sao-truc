---
title: 'Welcome and first-run setup redesign'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '4d83e2dec56a27f6e009724ca20b1da7d334c640'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-welcome-setup.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A first-time visitor lands straight on a setup form before knowing what Gió Trúc is, cannot skip it without picking a tông, sees a "10 lỗ · sắp có" choice, and gets no sign on step 3 that the mic is actually listening (audit F1, F2, F4).

**Approach:** Add a Welcome screen as step 0 of `#/setup` with "Bắt đầu", "Xem bài nhạc trước" and "Bỏ qua thiết lập" on every step (skip creates the default "Sáo Rê · 6 lỗ" profile when none exists, then opens Library). Restyle steps 1–3 per `mockups/key-welcome-setup.html` with the story-25 primitives: step progress in the top bar, tông choice tiles, explained mic permission, and a live "Đang nghe" pill, 5-bar level meter, breath ribbon and fingering on the test note.

## Boundaries & Constraints

**Always:** Reuse story 25 primitives (`Button`, `ButtonLink`, `StepProgress`, `Notice`, `BrandLockup`) and tokens only. Every string via `t()` in `vi.json` and `en.json`, with the `{address}` slot instead of a hard "bạn". PitchFrames reach the level meter and ribbon through refs on `requestAnimationFrame`, never React state (AD-3); live regions throttled to ≤1/s. Disabled "Tiếp" shows the visible reason "Chọn tông sáo để tiếp tục." Mic denied keeps Library reachable. Keep the existing test ids (`setup`, `data-step`, `setup-next`, `setup-mic`, `setup-success`, `setup-done`, `setup-skip`). `npm run check` passes.

**Never:** No route changes and no change to the first-run redirect rule (still Library → `#/setup` when no profile exists). No change to scoring, held-session, AudioEngine or the profile data model. No 10-hole option or "sắp có" label. No engraved-score work (story 28). No phone/tablet redesign below 1024px. No dark-theme tuning (story 35).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | No profile, open app | Redirect to `#/setup`, Welcome shows (`data-step="0"`), top bar lockup only | N/A |
| Welcome → skip | No profile, "Xem bài nhạc trước" | Creates and activates "Sáo Rê · 6 lỗ" (A4 440), opens Library, no redirect back | Create fails → error notice on Welcome, stay; if a storage issue is active, open Library anyway |
| Skip on a step | "Bỏ qua thiết lập" on step 1–3 | Profile exists → keep it and open Library; none → create default Rê first | Same as above |
| Re-run from Settings/Tuner | A profile exists, open `#/setup` | Starts at step 1 (no Welcome, no "Quay lại" on step 1), current tông preselected | N/A |
| Direct load of `#/setup` | Profiles still loading | Nothing chosen until loaded, then step 0 or 1 by the rule above | N/A |
| Mic denied | Step 2, permission refused | Browser steps + "Thử lại" + "Bỏ qua bước này" (→ Library) | i18n error via `Notice`/`ErrorNotice` |
| Silence / air / near | Step 3 frames | 8s silence hint, air hint, near hint as today; pill + meter always visible; meter bars grey below gate | Engine `needsGesture` → paused state with "Nghe tiếp" |

</frozen-after-approval>

## Code Map

- `src/features/setup/SetupScreen.tsx` -- owns `step: 0|1|2|3`; initial step from `useProfileStore` `loaded` + `profiles.length` (0 → Welcome, else 1). Renders the top-bar slot content (StepProgress on steps 1–3, "Bỏ qua thiết lập" on 1–3) and the step body. Replace the old `setup.progress` text and bottom `setup-skip` link.
- `src/features/setup/FluteStep.tsx` -- profile matching/creation in `onSubmit` (lines 22–49); extract to `ensureProfile(tong)` in a new `src/features/setup/ensure-profile.ts` reused by skip (default `'D'`, holes 6, name `settings.flute.defaultName`).
- `src/features/setup/MicStep.tsx` -- `engine.start()` inside the click must stay synchronous; `MicDeniedHelp` from `app/mic`.
- `src/features/setup/TestNoteStep.tsx` -- `createHeldSession` status drives words; `Listening` hints keep their keys (`setup.test.air|near|in|far|silence|paused`). Success block + Calibration unchanged in behaviour.
- `src/app/practice/held-session.ts` -- read only. `engine.pitch.subscribe(frame)` gives `frame.rms`, `frame.midi`; `engine.config.gateRms` is the gate.
- `src/core/pitch` -- `notePartsOf`, `RIBBON_RANGE_CENTS`, `tuneZoneOf`, as used by `src/features/tuner/use-tuner-loop.ts` (pattern to copy; features may not import tuner).
- `src/ui/BreathRibbon.tsx`, `FingeringDiagram.tsx`, `MiniStaff.tsx`, `NoteBadge.tsx`, `StepProgress.tsx`, `BrandLockup.tsx`, `Button.tsx` -- reuse as is.
- `src/ui/AppTopBar.tsx`, `AppShell.tsx` -- `lockup` variant gets an end slot element the setup screen portals into.
- `src/core/music/index.ts:20` -- `TONGS` codes C…Bb; `tongName()` for the localized name; the code is the secondary letter on the tile.
- `src/content/songs/trong-com.json` -- source of the Welcome preview notes (first bars).
- `src/features/setup/setup.test.tsx` -- 13 existing tests; first visit now starts on step 0.
- `e2e/success-signal.spec.ts:118-127` -- expects step 1 on first load.

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/AppTopBar.tsx`, `src/ui/TopBarSlot.tsx`, `src/ui/index.ts` -- `lockup` variant renders an empty `.app-top-bar__slot` (flex end); `TopBarSlot` portals its children into it (renders nothing if absent) -- keeps the banner landmark while Setup owns its state.
- [x] `src/ui/LevelMeter.tsx` -- 5 bars, `aria-hidden`, owner writes `data-level` (0–5) and `data-gated` on the root via ref; gated bars use `on-surface-faint` -- reusable by stories 29/31/32.
- [x] `src/ui/ListeningPill.tsx` -- mic icon + label ("Đang nghe" / "Đã tạm dừng") + pulsing dot (pulse off under reduced motion).
- [x] `src/features/setup/ensure-profile.ts` -- `ensureProfile(tong)` and `ensureDefaultProfile()` (no-op when any profile exists) returning `Result`.
- [x] `src/features/setup/WelcomeStep.tsx` -- overline "Miễn phí · Không cần tài khoản", `display` headline, lead, three feature rows (score with fingering, listens and points out each note, private on your device), "Bắt đầu" (primary-lg) → step 1, "Xem bài nhạc trước" (secondary) → skip, meta "3 bước, khoảng 1 phút", "Chưa có sáo?" line, and a decorative preview card (title "Trống cơm", `MiniStaff` of the first ~8 notes with names, one `FingeringDiagram` for La, "Bạn vừa thổi · La · Đúng" sample) on the right of a 12-col grid.
- [x] `src/features/setup/SetupScreen.tsx` -- step state machine, top-bar slot content, "Quay lại" handling (step 1 → Welcome only when it was shown; 2 → 1; 3 → 2), skip handler with the matrix's error rule.
- [x] `src/features/setup/FluteStep.tsx` -- kicker "Bước 1/3 · Sáo của bạn", headline, lead, `role=radiogroup` of 7 tông tiles (name + letter, Rê tagged "Phổ biến", arrow keys), flute hint card, fixed "6 lỗ" info, footer: Quay lại / "Bạn đổi lại được trong Cài đặt…" / "Tiếp" with `disabledReason`.
- [x] `src/features/setup/MicStep.tsx` -- mic icon, kicker, headline, lead, 3 numbered rows, a token-drawn generic permission box (no browser branding), privacy note; footer Quay lại / "Để sau, chỉ nghe mẫu" (ghost → Library) / "Bật micro" (busy: "Đang mở micro…"); denied: `MicDeniedHelp`, "Thử lại", "Bỏ qua bước này".
- [x] `src/features/setup/TestNoteStep.tsx` -- kicker with `ListeningPill`; big note card ("Chưa có nốt" until voiced, lowest-note suggestion caption); panels "Âm lượng micro" (`LevelMeter`), "Độ chuẩn" (`BreathRibbon`), "Thế bấm" (current or lowest note); one rAF loop subscribed to `engine.pitch` writes meter + ribbon via refs; message line keeps the live region; success: jade note, check badge, "Chuẩn · lệch N cent", fingering, footer Quay lại / "Hiệu chỉnh A4" / "Vào thư viện"; else footer Quay lại / hint / "Bỏ qua bước này".
- [x] `src/ui/base.css` -- `.setup-*`, `.welcome-*`, `.tong-tile`, `.level-meter`, `.listening-pill`, slot styles; remove dead `.setup` rules.
- [x] `src/content/i18n/vi.json`, `en.json` -- `welcome.*`, new `setup.*` keys; delete `setup.flute.holesTen`, `setup.flute.soon`, `setup.progress` if unused.
- [x] `src/features/setup/setup.test.tsx` -- update for step 0; add: Welcome skip creates default Rê and navigates to Library; skip with an existing profile creates nothing; re-run starts at step 1; disabled Tiếp reason is described; tông radiogroup arrows; back navigation; level meter `data-level` rises with rms and `data-gated` below gate; create failure shows the error and stays.
- [x] `src/ui/primitives.test.tsx` -- TopBarSlot portals into the lockup bar; LevelMeter/ListeningPill render.
- [x] `e2e/success-signal.spec.ts` -- click `welcome-start` before expecting step 1 (one line; flow change, not a screenshot).

**Acceptance Criteria:**
- Given a first visit at 1440×900, when the app opens, then Welcome shows with the lockup only in the top bar, both CTAs, and the preview card; no tabs, no bottom bar.
- Given steps 1–3, then the top bar shows the 3-step progress (current `aria-current="step"`, done steps marked) and "Bỏ qua thiết lập".
- Given step 1, then no "10 lỗ" or "sắp có" text appears and "Tiếp" stays disabled with its visible reason until a tông is picked.
- Given step 3 with the mic live, then "Đang nghe", the meter, the ribbon and a fingering are visible before any note is heard.
- Given `npm run check`, then typecheck, lint, Vitest, build and bundle check pass.

## Implementation Notes

- Implemented by a subagent from this spec. `npm run check` is green (89 files, 1262 tests; initial JS 152.5 KB gzip), and `e2e/success-signal.spec.ts` passes on desktop and Android.
- "Bỏ qua thiết lập" is a top-bar button (`setup-skip`), since skipping may have to create a profile first. The per-step skips are `setup-mic-later` (step 2) and `setup-skip-step` (step 3).
- Step 3: the visible message line updates immediately, and screen-reader announcements go through a hidden `role=status` region (`setup-announce`) throttled to one per second.
- `levelOf(rms)` maps −60…0 dBFS onto the 5 bars. Stories 29, 31 and 32 may retune it.
- The Welcome preview notes are constants copied from `trong-com.json` bars 1–3, because features cannot import content. They render at sounding pitch, so they sit on ledger lines above the staff.
- The success headline drops the mock's "Tuyệt vời". The English strings are the implementer's own wording; all copy is still a draft.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | blind, edge | Success caption says "Chuẩn" for an `offpitch` hold (≤50c) | medium | `evaluateHeld` returns `{state:'offpitch'}` for holds of 11–50c (held.test.ts:30); the caption ignores the state | patch |
| 2 | blind, edge | Meter/ribbon freeze on success or pause; "Micro đang bật" stays after the 10s idle stop | medium | `useLiveMeters(!result)` stops without resetting; the last frame persists while `needsGesture`; `IDLE_STOP_MS` releases the mic | patch |
| 3 | edge, blind | In-flight actions unguarded (Bắt đầu during skip, Back during save, Back/Later while `engine.start` is pending) | low | The permission prompt can stay open for seconds, then `onNext` jumps steps; fixed with disabled props | patch |
| 4 | blind | Double-click skip creates two profiles | false | Discrete clicks flush synchronously in React 18, so the second click sees `skipping=true`; covered anyway by #3's disabled button | reject |
| 5 | edge | Skip during FluteStep save creates two flutes | low | Needs a click within the save's milliseconds; a shared busy flag adds plumbing | reject |
| 6 | edge | Alt/Ctrl/Meta+Arrow swallowed by the tông group | low | One-line modifier guard | patch |
| 7 | blind | Tile accessible name "RêDPhổ biến"; the letter duplicates under letter naming | medium | Name computed from all text nodes; the test switched to a `data-tong` selector | patch |
| 8 | blind | Step names `display:none` <1024px hide them from AT | low | Direct CSS swap to visually-hidden | patch |
| 9 | blind, edge | TopBarSlot queries once; a remount detaches it | low | The variant is fixed per route and the screenshot shows it working; covered by the #10 test | reject |
| 10 | verif | Step progress and skip never asserted inside the real App shell | medium | `renderSetup()` builds its own bar; App tests stop at the Welcome | patch (test) |
| 11 | verif | Failed top-bar skip on steps 1–3 untested | medium | Only the Welcome failure branch is tested | patch (test) |
| 12 | blind, edge | Success not announced to screen readers | medium | Pre-existing: the old result branch also replaced the `role=status` Listening region with non-live markup | defer |
| 13 | edge | Engine `error`/`idle` on step 3 still shows "Đang nghe" | low | Pre-existing behaviour; needs a device loss mid-step; adds states | reject |
| 14 | edge | `engine.resume()` failure silent | low | Pre-existing (same code before); adds error state | reject |
| 15 | edge | Navigate after unmount if skip resolves late | low | Requires leaving within the write's milliseconds; adds a mounted ref | reject |
| 16 | blind | Welcome preview constants can drift from trong-com.json | low | Decorative; adds a content-loading test for a spec-decided copy | reject |
| 17 | blind | `.welcome__played` right:-20px overflows | false | The page keeps ≥48px side margins, so the card stays inside the viewport (screenshot 0-welcome.png) | reject |
| 18 | blind | English instructions read as statements ("You press …") | low | Direct string correction | patch |
| 19 | blind | Many hard-coded px sizes in the new CSS | low | Cosmetic system drift; a token sweep is not a direct correction | reject |
| 20 | blind | Chart error at steps 2–3 leaves only the top-bar skip | low | Needs broken shipped content; the top-bar skip is an exit | reject |
| 21 | blind | Missing e2e for the skip path, keyboard, English | low | Unit tests cover these paths; e2e sweep is story 35 | reject |
| 22 | blind | Spec and sprint status missing from the diff | false | Excluded from the review diff on purpose | reject |
| 23 | edge | Default profile named "Sáo Rê", not "Sáo Rê · 6 lỗ" | false | "· 6 lỗ" is the chip's format (`shell.fluteChip`) from the profile's holes, not part of the name | reject |
| 24 | edge | "Message line keeps the live region" claim | low | Same root as #12: the region exists while listening and goes on success | defer (with #12) |

## Design Notes

Choices made without asking (override at the checkpoint):
- **Welcome only on a first visit.** Re-running setup from Settings/Tuner starts at step 1; Welcome sells the product to someone who has not chosen yet.
- **CTA wording** follows the Public-release Additions table ("Xem bài nhạc trước"), not Flow 0's older "Bỏ qua, xem bài mẫu". The mock's extra top-right "Đã quen rồi? Bỏ qua" on Welcome is dropped: two CTAs already cover it.
- **Step progress in the top bar** via a portal slot, as the mock draws it, so the `banner` landmark stays single and App.tsx needs no setup state.
- **Welcome preview** is a static `MiniStaff` + drawn fingering, not the OSMD sheet: story 28 decides the engraving engine, and Welcome must stay light (initial-JS budget). It is decorative (`aria-hidden` on the visuals, one text alternative).
- **e2e**: one added click keeps the success-signal flow green; selector/screenshot sweeps stay in story 35.

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test e2e/success-signal.spec.ts` -- expected: passes.

**Manual checks:**
- `npm run dev`, clear site data, 1440×900: Welcome → Bắt đầu → Rê → Bật micro → blow; also Welcome → Xem bài nhạc trước lands on Library with "Sáo Rê · 6 lỗ" in the flute chip and no bounce back.
