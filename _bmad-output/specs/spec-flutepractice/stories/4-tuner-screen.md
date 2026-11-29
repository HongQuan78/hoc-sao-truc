---
title: 'Tuner screen'
type: 'feature'
created: '2026-11-18'
status: 'done'
route: 'dispatch'
baseline_commit: 'c4026c012c43ad17f2216c656b990f13efe2305b'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `#/tuner` is a placeholder. The learner has no standalone way to see which note they are blowing and how far it is from true (CAP-2).

**Approach:** Replace the placeholder with the Tuner. It has a note card (name, octave, Hz, cents, fingering), a breath ribbon from −50 to +50c, a 5 s pitch trail, gate, air and silence states, and A4 and tông selectors that write through the profile store. The engine is reconfigured by the existing config bridge. Frames are read through refs and drawn on `requestAnimationFrame`, never through React state (AD-3).

## Boundaries & Constraints

**Always:**
- **Zones** (DEFAULT_SCORING_CONFIG): `in` when |c| ≤ 10, `near` when ≤ 25, otherwise `far`. Edges are inclusive. Cents = `100·(midi − round(midi))` from `PitchFrame.midi`; A4 is never reapplied.
- **Feedback** always pairs a glyph, a word and a colour through `FEEDBACK_STYLE`:
  - in → ✓ "Chuẩn"
  - near → ∿ "Hơi cao" / "Hơi thấp" plus signed cents
  - far → ✕ "Cao" / "Thấp" plus signed cents
  - Words lead, numbers follow. Cents use a real minus sign and "±0".
- **Ribbon** (DESIGN breath-ribbon):
  - A 56 px pill with a green ±10c centre and amber shoulders to ±25c. There is no red zone.
  - The marker is a bamboo node coloured `on-surface`, smoothed with `k = 1 − exp(−dt·11)` (30 under reduced motion). No spring or bounce.
- **Trail:** a 76 px canvas showing the last 5 s, with the newest sample on the right.
  - Segments are coloured by zone (in = correct, near = offpitch-fill, far = wrong), with colours read from CSS tokens so they follow the theme.
  - A segment is broken when either sample is unvoiced, the gap is over 120 ms, or the jump is over 40c.
- **Gate:** below the gate the name shows "—" and the ribbon fades, after the last stable note has been held for 600 ms.
  - Air: "Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới." (`isAir` from `core/scoring/held`)
  - 8 s with no voiced or air frame: "Mình chưa nghe thấy gì. Thổi mạnh hơn chút, hoặc chỉnh ngưỡng ồn."
  - Idle prompt: "Thổi một nốt bất kỳ — mình đang nghe."
  - Sharp hint: "Hơi cao một chút. Thổi nhẹ hơn, hoặc xoay sáo ra ngoài."
  - Flat hint: "Hơi thấp một chút. Thổi mạnh hơn chút, hoặc xoay sáo vào trong."
  - In-tune hint: "Chuẩn rồi. Giữ hơi đều như thế."
- **Mic:**
  - Before the mic is on, an invite card shows "Cho phép micro để mình nghe {address} thổi." with one "Bật micro" button, which calls `engine.start()` inside the tap.
  - `needsGesture` shows a resume tap.
  - `mic.denied` shows the browser-specific steps and "Thử lại".
  - `Space` toggles listening (subscribe or unsubscribe). It is ignored while focus is in a form control.
- **Live region:** `aria-live="polite"` with "{note} {octave}, chuẩn|cao|thấp". It is written at most once per second, only while voiced and only when the text changes. Canvas and ribbon visuals are `aria-hidden`.
- **A4:** a stepper from 438 to 445 in 0.5 Hz steps, using `profileStore.stepA4` on the active profile.
- Tapping the fingering diagram toggles the fingering name.
- Phone: below 768 px the note card fills the screen.

**Never:**
- No per-frame `setState` or store writes. No `engine.configure` from the feature. No imports from other features or from adapters.
- Not in this story:
  - noisy-room banner and noise-gate UI (story 15)
  - 20-minute break toast
  - first-note celebration (already in Setup)
  - scoring or history

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| In tune | D5, +4c | "Rê 5", ✓ Chuẩn, green ribbon glow | N/A |
| Sharp | +18c | ∿ "Hơi cao +18", sharp hint | N/A |
| Far flat | −40c | ✕ "Thấp −40", marker clamped at −50 | N/A |
| Note ends | Voice stops | Last note held 600 ms, then "—" and fade | N/A |
| Air | rms ≥ 1.5·gate, clarity ≤ 0.7 | Air hint, "—" | N/A |
| Silence | 8 s with no voice | Silence hint | N/A |
| A4 change | Stepper +0.5 | Profile a4Hz 440.5 → engine config follows | Write fails → ErrorNotice |
| No profile | `activeProfileId` null | Selectors disabled with a link to `#/setup`; tuner still runs on defaults | N/A |
| Mic denied | `start()` → `mic.denied` | Browser steps + Thử lại | No throw |
| Interrupted | state `needsGesture` | Resume button | N/A |
| Tông change | Active Rê-6, pick Sol | Activates the existing Sol-6 profile, or creates and activates "Sáo Sol" at A4 440. The Rê profile is unchanged | Write fails → ErrorNotice, selection reverts |

**Decisions (2026-11-18):**
- **Tông selector switches flutes:** picking a tông activates the profile with that (tông, current holes), choosing the first match. If none exists, it creates one with the default name and activates it, as Setup re-run does. It never edits the tông of an existing profile, so each flute keeps its own A4.
- **Size:** the full spec of about 2,650 tokens is kept. The human did not ask to split it.

</frozen-after-approval>

## Code Map

- `src/features/tuner/TunerScreen.tsx` -- the placeholder to replace. The route, the `T` shortcut and the nav entry already exist (`App.tsx:20,32`).
- `src/app/audio-engine/index.ts` `engine` -- `start/resume → Result`, `state` with `subscribeState`, and `pitch.subscribe`. The mic stops 10 s after the last unsubscribe. Denied means `state==='error' && lastError.code==='mic.denied'`.
- `src/app/audio-engine/config-bridge.ts` -- already derives a4Hz and acceptHz from the active profile and chart. Do not change it.
- `src/app/stores/profile-store.ts` -- `stepA4` (queued), `create`, `activate`, `useActiveProfile`. `settings-store` holds `naming` and `noiseGateRms`.
- `src/core/music/index.ts` -- `TONGS`, `tongName`, `naming()` + `renderToken`, `fingeringFor`, `fingeringNameOf`, `A4_MIN_HZ/MAX/STEP`. `src/app/content/fingering.ts` `loadChart`.
- `src/core/scoring/held.ts` -- the air predicate (`AIR_RMS_FACTOR`, `AIR_MAX_CLARITY`) to export and reuse. `config.ts` has `TuneZone` and zones.
- `src/ui/feedback-style.ts` `FEEDBACK_STYLE`, `NoteBadge`, `FingeringDiagram` (size 14). The `.stepper`, `.choice-group`, `.card` CSS is in `ui/base.css`, and the tokens are in `ui/tokens.css`.
- `src/features/setup/MicStep.tsx:76` `MicDeniedHelp` and `browser.ts` -- move them to `src/app/mic/` so both features can use them. Setup then imports from there.
- `src/features/dev-pitch/DevPitchScreen.tsx:53-135` -- the pattern to follow: subscribe outside React, write the DOM through refs in rAF, and keep `t` in a ref.
- `src/features/setup/setup.test.tsx:11-71` -- the fake engine and the `voiced/quiet/hold` frame helpers to copy.
- Prototype `prototype.html` 1433–1446 (Ribbon), 1575–1598 (trail), 1526–1554 (states, live region) -- reference only. The spines win.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/pitch/tuner.ts` -- `tuneZoneOf(cents)`, `smoothToward`, a trail ring buffer (push and prune > 5.2 s), and `trailSegments` with the break rules -- pure and testable (AD-1)
- [x] `src/core/scoring/held.ts` -- export `isAir(frame, gateRms)`, used by `evaluateHeld` -- single definition
- [x] `src/app/mic/` -- move `MicDeniedHelp` and `browser.ts` there and update the Setup imports -- shared without a feature-to-feature import
- [x] `src/ui/BreathRibbon.tsx`, `src/ui/PitchTrail.tsx` -- presentational, token-styled, `aria-hidden`, exposing marker and canvas refs -- DESIGN Components
- [x] `src/features/tuner/` -- the screen, the rAF controller (diffed DOM writes, low-rate React state only when the status changes), the live-region throttle, the selectors, Space and the mic states -- CAP-2
- [x] `src/content/i18n/{vi,en}.json` -- `tuner.*` keys (no digits) -- AD-11
- [x] Tests -- core unit tests (zones and edges, smoothing, trail breaks); a component test with the fake engine covering the matrix rows, the live-region throttle and the A4 stepper writing the profile

**Acceptance Criteria:**
- Given the tuner is running, when frames arrive at about 90 Hz, then React does not re-render per frame (the status-change render count is bounded in the test).
- Given `npm run check` and `npm run e2e`, both pass, and the initial JS stays ≤ 250 KB gzip (the tuner chunk is lazy).

## Implementation Notes

## Spec Change Log

## Review Triage Log

Review pass 1 (2026-11-18). Layers: blind, edge-case, verification-gap.

| # | Finding | Verdict | Route | Evidence |
|---|---------|---------|-------|----------|
| 1 | The shown note freezes when frames stop (engine `needsGesture` or `error`) | medium | patch | The hold expires only in `model.step`, and the loop's `active` is just `listening`. |
| 2 | Stopping the loop leaves the trail, marker position and chip cents stale | low | patch | Cleanup resets only Hz, cents and the ribbon attributes. The fix is a direct cleanup. |
| 3 | `octaveOf` duplicates octave maths in the feature | low | patch | AD-1 puts note maths in core. The fix is a direct swap to the core helper. |
| 4 | The e2e trail assertion passes with the default 300 px canvas | low | patch | Verification-gap (pre-verified). `width > 0` holds without drawing. |
| 5 | Marker position and reduced motion are never asserted | low | patch | Verification-gap (pre-verified). Only `data-target` is checked. |
| 6 | The trail does not break across a note change at the same cents offset | low | reject | Matches the spec's break rules and the prototype. The fix adds a field and a branch. |
| 7 | Trail and ribbon use different reference notes during the 3-frame candidate window | low | reject | Lasts at most 2 frames (about 20 ms). |
| 8 | The user's zone settings are ignored | false | reject | Zones are the fixed `DEFAULT_SCORING_CONFIG`. No setting changes them. |
| 9 | Duplicated i18n strings between Setup and Tuner | low | reject | Separate screens may diverge in copy, with no named harm. |
| 10 | The fingering-name toggle ignores later setting changes | low | reject | That setting's UI arrives in story 15. The fix adds an effect. |
| 11 | An A4 or tông change does not reset the trail | low | reject | A 0.5 Hz step shifts cents by about 2c, which is cosmetic. |
| 12 | Missing unit tests for `drawPitchTrail`, the NoteBadge `detailRef` and e2e sharp/flat | low | reject | Drawing is covered by patch 4. The rest is low value. |
| 13 | The `.icon-button` base change restyles other screens | low | reject | Intentional fix of the default button border. TopBar keeps a transparent background. |
| 14 | The spec file is missing from the diff | false | reject | The diff generator excluded `_bmad-output`. The spec exists. |
| 15 | `.visually-hidden` live region leaves a grid gap | false | reject | `position: absolute` takes it out of grid flow. |
| 16 | Refs are mutated during render | low | reject | Same pattern as DevPitchScreen. No observed harm. |
| 17 | Live region merges near and far and never announces the stop | false | reject | The frozen intent mandates "chuẩn\|cao\|thấp", only while voiced. |
| 18 | `trailDirty` is cleared when the canvas has zero size | low | reject | The next frame (about 11 ms) re-dirties it. |
| 19 | Space does nothing while the engine is `starting` | low | reject | Only during the brief permission prompt. |
| 20 | Space on a link or `role=button` is swallowed | false | reject | Links activate on Enter, not Space, and the tuner has no `role=button` elements. |
| 21 | A double tông click creates duplicate profiles | false | reject | React flushes discrete events synchronously, so `pendingTong` disables the buttons before the second click. |
| 22 | `startError` persists after the engine runs through another path | low | reject | The only paths to running go through `listen`, which clears it. |
| 23 | A `loadChart` failure hides the fingering silently | low | reject | Charts are bundled content validated by a test (as in story 3, row 19). |
| 24 | The chip's cents slot is empty until the next rAF | low | reject | Sub-frame (≤ 16 ms). |

## Design Notes

- **Far colour:** DESIGN forbids a "red wall", so the ribbon has no red zone. A thin red line in the trail and the ✕ chip follow SPEC's "red beyond 25c" through `FEEDBACK_STYLE.far`.
- **Stable note:** the shown note changes only after the new nearest semitone has held for 3 consecutive voiced frames. This stops the name flickering between neighbours at ±50c.

## Verification

**Commands:**
- `npm run check` -- expected: all stages pass
- `npm run e2e` -- expected: passes

**Manual checks:**
- On a real sáo: hold notes sharp and flat, stop blowing, breathe only air, change A4 and tông, deny the mic once, and press Space.
