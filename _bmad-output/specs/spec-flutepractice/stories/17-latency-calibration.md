---
title: 'Latency calibration (Độ trễ)'
type: 'feature'
created: '2026-12-04'
status: 'done'
baseline_commit: '0bb9ac937e0b09b9cebdefd9e6edb1c8935b5a76'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/pitch-and-scoring.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** CAP-13 promises latency calibration, but story 10 shipped Theo nhịp with only the default mic offset (outputLatency + baseLatency). Learners on laggy devices are graded late, and they can't see, set or reset either offset.

**Approach:**
- Add a Settings "Độ trễ" card. It shows both offsets and runs a tap-along calibration over metronome clicks. A reset clears the calibration.
- Pure calibration and "looks late" maths go in `core/timing`. The run itself is an app-layer controller on the lesson-audio click scheduler.
- After a Theo nhịp run that looks consistently late, Results suggest calibrating, once per device.

## Decisions (human, 2026-11-29; carried from story 10 and deferred-work)

- Option A: one tap-along sets both offsets. `tapOffsetMs` = median tap lag, and `micOffsetMs` = `tapOffsetMs` + engine input latency.
- Pattern: 4 lead-in clicks + 8 counted clicks at 100 BPM.
- Fewer than 6 taps, or a spread of 60 ms or more, means try again.
- Suggest when the median `onsetMs` is ≥ 60 ms over ≥ 8 onsets.

## Boundaries & Constraints

**Always:**
- **Matching.** Each counted click takes the first tap within ±250 ms of it. Lag = tap − click (ms, signed). Taps in the lead-in and unmatched taps are ignored.
- **Result.** Valid when there are ≥ 6 lags and max − min < 60 ms.
  - Then `tapOffsetMs` = round(median), and `micOffsetMs` = round(median + `inputLatencyS`·1000), where a missing or non-finite latency counts as 0.
  - Otherwise, "try again" with the reason (too few taps, or uneven taps) and nothing is written.
- **Capture.** Clicks come from `lessonAudio.startPattern({ bpm: 100, beatsPerBar: 4, bars: 2 })`, with click k at `t0 + k·0.6 s`. Taps are stamped with `lessonAudio.now()` on pointerdown of a ≥ 44 px pad, or on Space/Enter while the pad has focus.
  - The run ends 250 ms after the last click. Cancel, or leaving the screen, stops the clicks and writes nothing.
  - The audio lease is released afterwards.
- **Card display.**
  - Micro offset: "{n} ms" when calibrated. Otherwise "Tự động" plus the current default ms when `engine.timing()` is available.
  - Tap offset: "{n} ms".
  - "Đặt lại" sets `micOffsetMs: null, tapOffsetMs: 0`. It is disabled when both are already at those values.
- **Suggestion.**
  - Shown when a finished `tempo` run has ≥ 8 non-null `onsetMs` with a median ≥ 60 ms, and `device.latencyHintSeen` is false.
  - Results show "Có vẻ âm thanh bị trễ. Hiệu chỉnh độ trễ?" with a "Hiệu chỉnh" button.
  - The flag is written true when the suggestion is shown, so it never shows again.
  - "Hiệu chỉnh" closes Results and goes to `#/settings` with the Độ trễ card scrolled into view and its calibration panel open (the run starts on the learner's "Bắt đầu").
- **Persistence.** New `device.latencyHintSeen` (default false). It is read through the existing merge-over-defaults, with no Dexie version bump. Update the Settings row in `data-model.md`.
- Writes go through `useSettingsWriter` (a write error shows on the card). Strings go through `t()` (vi/en, `{address}` where the learner is addressed). Taps update a live count ("{n}/8"), announced at most once per second.

**Never:**
- No compensation outside `core/timing.align()`. Calibration only measures; it never aligns.
- No worklet analysis-delay term, no per-profile offsets, and no auto-applied offsets without a valid calibration.
- No change to how Theo nhịp grades or snapshots offsets (`micOffsetOf` stays).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Steady tapper | 8 taps at +80…+110 ms, inputLatency 0.012 s | tap 95, mic 107 (median 95) | N/A |
| Too few | 5 matched taps | "try again", too few; nothing written | N/A |
| Uneven | 8 taps, lags 20…85 ms | "try again", uneven (spread 65) | N/A |
| Lead-in taps | Taps on lead-in clicks + 8 good taps | Lead-in ignored; valid | N/A |
| Double tap | Two taps within one click's window | First counts; second ignored | N/A |
| No input latency | `timing()` null | mic = tap | Treat as 0 |
| Cancel | Cancel mid-run | Clicks stop; offsets unchanged | N/A |
| Reset | mic 107, tap 95 | mic null ("Tự động"), tap 0 | Write error → card alert |
| Late run | Tempo run, 10 onsets, median 120 ms, flag false | Suggestion shown; flag true | N/A |
| Seen | Same run, flag true | No suggestion | N/A |
| Few onsets | 7 onsets at +150 ms | No suggestion | N/A |
| Wait run | Chờ run | No suggestion | N/A |
| Old row | Stored device without `latencyHintSeen` | Reads false | N/A |

</frozen-after-approval>

## Code Map

- `src/core/timing/` -- new `latency.ts` (exported from `index.ts`):
  - `calibrateTaps(clickTimesS, tapTimesS, inputLatencyS)` → `{ ok: true, tapOffsetMs, micOffsetMs } | { ok: false, reason: 'tooFew' | 'uneven', matched }`.
  - `looksLate(onsetsMs)` → boolean.
  - Pure: no clocks.
- `src/core/schemas/settings.ts` (:17-23, :56, :76) -- add `latencyHintSeen` to `DeviceSettings`, the default and the validator. `src/adapters/storage/settings-repo.ts` `withDefaults` already deep-merges `device`. Update the `db.test.ts:56` expectation.
- `src/app/theory/lesson-audio.ts` -- reuse `startPattern` (:129), `now()` and `release()`. Do not fork the click scheduler. `transport.ts` count-in is song-internal; leave it alone.
- `src/app/audio-engine` -- `engine.timing()?.inputLatencyS` is the engine input latency (base + track latency, engine.ts:387).
- New `src/app/practice/latency-calibration.ts` -- the controller and a small zustand store. Phases: `idle | running {taps} | result | retry {reason}`. Actions: `start()`, `tap()`, `cancel()`, `requestOpen()` (sets `openRequested` for the Settings card) and `consumeOpen()`. It takes injected `audio`, `timing` and timer deps for tests, and writes through `useSettingsStore.update({ device: { ...s.device, … } })`.
- `src/app/practice/publish-results.ts` (:29) + `store.ts` `RunSummary` (:33) -- for tempo runs, when `looksLate(rows' onsetMs)` and the flag is unseen, set `summary.latencyHint = true` and write the flag. Use an injected flag like `HeadphoneHintFlag` (`wait-practice.ts:31`, wiring in `index.ts:70-76`).
- `src/features/settings/LatencyCard.tsx` (new) -- uses the `SettingsCard` / `MicCard` pattern. Added last in `SettingsScreen.tsx`. Holds the tap pad, live count, result and retry text, and Đặt lại. On mount, if `openRequested`, it consumes it, opens the panel and calls `scrollIntoView`.
- `src/features/song/ResultsSheet.tsx` -- the suggestion row when `summary.latencyHint`. Its button calls `requestOpen()`, `waitPractice.closeResults()` and navigates to `ROUTES.settings` (see `app/router`).
- `src/content/i18n/{vi,en}.json` -- `settings.latency.*`, `song.results.latencyHint*`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/timing/latency.ts` (+ `latency.test.ts`) -- matching, median, spread, offsets and `looksLate`, covering every matrix row with numbers.
- [x] `src/core/schemas/settings.ts`, `db.test.ts`, `data-model.md` -- the new flag and the old-row read.
- [x] `src/app/practice/latency-calibration.ts` (+ test) -- the run with fake audio and clock: lead-in taps, double tap, cancel, release, write on success only.
- [x] `src/app/practice/{publish-results,store,index}.ts` (+ timed-session or publish test) -- the suggestion gating and the once-only flag write.
- [x] `src/features/settings/{LatencyCard,SettingsScreen}.tsx` (+ `settings.test.tsx` cases) -- the display, a calibration through the pad, try again, Đặt lại, and the write error.
- [x] `src/features/song/ResultsSheet.tsx` (+ `tempo-mode.test.tsx` case) -- the suggestion and its navigation to the open panel.
- [x] `src/content/i18n/{vi,en}.json` -- strings.
- [x] `e2e/settings.spec.ts` -- the Độ trễ card shows "Tự động". After a seeded calibrated row and a reload it shows the stored ms, and Đặt lại persists across a reload.

**Acceptance Criteria:**
- Given a valid tap-along, when it ends, then both offsets are stored and shown, and the next Theo nhịp run snapshots the new `micOffsetMs`.
- Given `npm run check` and `npm run e2e`, then all pass.

## Implementation Notes

- The suggestion flag is written when the Results sheet actually shows it: at once for a pass that opens Results, and for a loop pass (Results closed) when a later stop opens them (`markLatencyHintShown` in publish-results, called from timed-session `openPending`). A loop pass that is superseded before its Results open writes nothing, so the suggestion can still show later.
- The calibration panel stays a click away ("Hiệu chỉnh" on the card); Results' "Hiệu chỉnh" opens it on arrival. The run itself only starts on "Bắt đầu".
- `RunSummary.latencyHint` is optional (absent = no suggestion), so existing summaries and fixtures stay valid.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-12-04.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Production `latencyHint` flag wiring (index.ts) never exercised; a wrong field would pass every test (verif-gap, blind) | medium | Pre-verified; all tests inject stub flags. | patch |
| 2 | Leaving Settings mid-run (unmount cleanup) untested (verif-gap, blind) | medium | Pre-verified; only Huỷ and controller `cancel()` are tested. | patch |
| 3 | "Tự động ({n} ms)" branch / `defaultMicOffsetMs` never rendered in a test (verif-gap) | medium | Pre-verified; jsdom has no timing and the e2e regex accepts any suffix. Display only. | defer |
| 4 | Stale `startPattern` result's `stop()` calls shared `voices.stopAll()`, silencing a restarted run (edge) | low | Real: start → cancel → start while voices first load; continuations resolve in order and the stale stop kills run 2's clicks. Needs a cancel+restart inside the first sample load; fix changes the lesson-audio API. | reject |
| 5 | Cancel/leave while `deps.save` is in flight still writes (edge, blind) | low | Real but the window is one IndexedDB put (ms) and the pad/Huỷ show for it; fix adds a saving phase. | reject |
| 6 | Phase stays `running` during the save (edge) | low | Same root and window as #5. | reject |
| 7 | Voice-load failure gives a silent run ending in "tooFew"; the catch branch never runs in production (edge, blind) | low | Real: `startPattern` resolves even when voices fail. Samples are precached offline, so rare; the fix changes `startPattern`'s contract. | reject |
| 8 | setTimeout vs audio clock drift ends the run early (edge) | false | Throttled timers fire late, not early; a suspended context also stops the clicks, so no counted click is lost. | reject |
| 9 | `markSeen` write error silently dropped (edge, blind) | low | Same `void update` pattern as the headphone hint; a failed IDB write is rare. | reject |
| 10 | `seen()` read while the markSeen write is queued → double show (edge) | low | Needs two Results opens inside one IDB write. | reject |
| 11 | Card does not re-render when `engine.timing()` appears later (edge) | low | Any later re-render updates it; cosmetic. | reject |
| 12 | Input-latency term lacks track latency when the mic is not open in Settings (blind) | maybe-false | `inputLatencyS` = base + `track.getSettings().latency`; whether the track exists when calibrating from Settings, and how big its latency is on Chrome/Android, needs a device check. | defer |
| 13 | No plausibility bound on offsets (blind) | false | The ±250 ms match window bounds every lag; the spec sets no other bound. | reject |
| 14 | Suggestion never returns after Đặt lại (blind) | false | Once-per-device is the spec'd intent. | reject |
| 15 | No screen-reader cue for lead-in vs counted clicks; two status regions (blind) | low | The clicks themselves are audible; the count is announced. Cosmetic for AT. | reject |
| 16 | Click times recomputed outside lesson-audio (blind) | low | Duplicated arithmetic; `t0` contract is documented in `PatternRun`. No current divergence. | reject |
| 17 | Deep imports of `latency-calibration`; `window.location.hash` instead of router helper (blind) | low | Works with `hrefs.settings()`; style only. | reject |
| 18 | e2e never runs the tap-along end to end; duplicated IDB shim types (blind) | low | Clock and pad are covered by unit tests; real-device calibration is the human follow-up. | reject |
| 19 | Pre-count taps kept in `taps` (blind) | false | They are ≥ 600 ms from the first counted click, outside ±250 ms, so never matched; the run is 12 clicks, so growth is bounded. | reject |

## Design Notes

Why `micOffsetMs` = tap lag + input latency: the learner taps or plays along with clicks they hear. Tap lag already includes output latency plus human reaction. A blown note also travels back through the input path, which taps skip. So the mic offset adds the input latency, and nothing is counted twice.

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npm run e2e` -- expected: settings spec green, others unchanged.

**Manual checks:**
- `npm run dev`: in Settings → Độ trễ, tap along to the clicks. Check the offsets, try again on sloppy taps, and Đặt lại. Run a Theo nhịp pass while deliberately late and check that the suggestion appears once only. The real-device calibration is the human's follow-up.
