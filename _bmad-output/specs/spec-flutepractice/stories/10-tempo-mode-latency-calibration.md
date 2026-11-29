---
title: 'Tempo mode (Theo nhịp) with latency offsets'
type: 'feature'
created: '2026-11-29'
status: 'done'
baseline_commit: '09af148512dd49bf39bb1796f9ea5c7d3d475284'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/pitch-and-scoring.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Learners can only practise in Chờ, which never checks rhythm. CAP-9 needs a Theo nhịp mode: the score runs at tempo, each note is graded live in all four categories with latency compensation, and Results show the on-time %.

**Approach:**
- A pure timed evaluator and a `TempoRun` reducer in `core/scoring`. They work in beats on frames already aligned by `core/timing.align()`.
- A timed session in `app/practice` that follows the clocked transport in a new `tempo` mode. Finished passes are saved and shown through the story 9 Results path.
- Theo nhịp joins the mode switch and the `3` key.
- The headphone hint shows on the first Theo nhịp play.

## Decisions (human, 2026-11-29)

- **Split:** the Settings latency card, the tap calibration and the post-run "Hiệu chỉnh độ trễ?" suggestion move to a later story (see deferred-work). This story uses the stored `device.micOffsetMs` if set, else the default.
- **Calibration rule for the later story:** option A, where one tap-along sets both offsets.

## Boundaries & Constraints

**Always:**
- **Timed grading.** Each note is graded on aligned frames over its window [start, end) in beats.
  - Right note means within `rightNoteCents` of the target.
  - Required hold = `max(durationRatio × dur, min(heldMinMs, 0.9 × dur))`.
  - If target coverage reaches it, the note is `correct` or `offpitch` by its median cents (`zones.in`).
  - Otherwise, if octave-of-target coverage reaches it, the note is `octave`, with cents folded and `octaveDir` set.
  - Otherwise, if one other note's coverage reaches it, the note is `wrong`. If nothing reaches it, `missed`.
- **Onset.** The first frame of the winning pitch at or after `start − onTimeMs`, and only if the frame before it was silent or a different note. Otherwise the note has no onset (null). `onsetMs` is signed.
- **Metrics.** On time means |onsetMs| ≤ `onTimeMs(tempoPct)`. `pctOnTime` = notes on time / notes with an onset (null when there are none). Tempo runs show it in Results instead of "—".
- **Runs (AD-14).**
  - A run is one pass from play (or loop A) to the song end or loop B.
  - Pause, stop, seek, or a mode or song change discards the run. A tempo change keeps it.
  - Every play from stop or pause has a one-bar count-in, with clicks that sound even when the metronome is off.
  - Each loop pass is saved, and the next pass has no count-in.
  - Results open as in story 9. The verdict compares only sessions with the same mode and section.
- **Latency.** Snapshot `offsets.micOffsetMs` = `Settings.device.micOffsetMs`, else (outputLatency + baseLatency) from the engine (0 where missing). It is captured when the run starts and applied only through `align()`, called only from `app/practice`.
- **Live colouring.** A note colours when its window closes, with the Chờ styles and glyphs. No "Thử chậm hơn?" chip in Theo nhịp.
- **Headphone hint.**
  - Text: "Đeo tai nghe để mình nghe rõ tiếng sáo của bạn."
  - Choices: "Chỉ dùng máy đếm nhịp" (flute samples off and metronome on, for the session) and "OK".
  - Shows once per device (`Settings.device.headphoneHintSeen`), on the first Theo nhịp play. Play continues after the choice.
  - In Theo nhịp, a "Tiếng sáo" toggle turns the samples back on.
- Strings go through `t()` (vi/en). Targets are ≥ 44px. Live-region announcements are capped at 1 per second.

**Never:**
- No calibration UI or late-timing suggestion (deferred), no "Vì sao?" (story 14), no Gõ nhịp pad (story 12).
- No Dexie version bump. The new Settings field falls back to its default on read.
- Never compensate latency outside `align()`, and never move the cursor from the scorer.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Clean run | Every note on pitch, onsets within ±40 ms | All correct, on-time 100%, saved `mode: 'tempo'` | N/A |
| Late player | Onsets +150 ms at 100% | Still correct (coverage ≥ 70%), on-time 0% | N/A |
| Slow tempo | 50% → window 200 ms; onset +150 ms | On time | N/A |
| Silence | Nothing voiced in a window | `missed`, onset null, left out of on-time | N/A |
| Octave | Target +12 held | `octave`, octaveDir 1 | N/A |
| Legato repeat | Same pitch carried over with no gap | Graded; no onset | N/A |
| Loop | Bars 3–4, two passes | Two sessions with abSection; the second has no count-in | N/A |
| Pause | Pause, then play | Run discarded; new run with a count-in | N/A |
| Uncalibrated | micOffsetMs null, latencies 0.02 + 0.01 s | Snapshot offset 30 ms | Missing latency → 0 |
| Old settings row | Stored row without `headphoneHintSeen` | Reads as false; the hint shows | N/A |

</frozen-after-approval>

## Code Map

- `src/core/timing/index.ts` -- add `align(t, offsetMs) = t − offsetMs/1000`. `positionAt` returns the raw (unclamped) beat.
- `src/core/scoring/` -- reuse `DEFAULT_SCORING_CONFIG.onTimeMs`, `NoteEvaluation`, `barKeyOf`, `mostMissedBars` and `verdictOf` (already mode-aware). New: `timed.ts` (`evaluateTimed` over beat-annotated frames `{t, beat, msPerBeat, midi}`) and `tempo-run.ts` (resolves notes as frames pass their end; rows are `NoteResult` with `onsetMs`). In `metrics.ts`, `runMetrics(total, rows, tempoPct?)` computes `pctOnTime` when it gets `tempoPct`.
- `src/core/schemas/settings.ts` + `src/adapters/storage/settings-repo.ts` -- add `device.headphoneHintSeen` (default false). `get` merges the stored row over `DEFAULT_SETTINGS` (deep for `device` and `naming`) before validating. Update the Settings row in `data-model.md`.
- `src/app/audio-engine/engine.ts` -- `EngineTiming` gains `outputLatencyS` and `baseLatencyS`.
- `src/app/transport/{store,transport}.ts`
  - `TransportMode` gains `'tempo'`, which plays like `listen`. The count-in runs from both stop and pause and its clicks always sound. `moveTo` stops playback, as in wait.
  - New store fields: `ended` (set in `checkEnd`; cleared by play, stop, seek and load) and `flute` (when false, `scheduleRange` skips `playNote`).
  - `beatAt(t)` reads the run's anchors. They are kept after a natural end until the next play, stop, seek or load.
  - `frame()` keeps segments until they are 2 s past, because aligned frames lag.
  - `runNotes()` covers the first pass. A new `passNotes()` returns the loop-range notes for wrap passes.
- `src/app/practice/`
  - New `timed-session.ts`, modelled on `wait-session.ts`. It subscribes while `mode==='tempo' && playing` and annotates each frame with `beatAt(align(frame.t, offset))`. A backward beat jump means a wrap: the pass finishes and a new run starts. After `ended` it drains until a frame passes the last note's end, or `micOffsetMs + 250` ms (injected timer), then grades what is left.
  - `store.ts`: `RunSnapshot` gains `mode` and `offsets`. `save-run.ts`: `sessionOf` uses them.
  - `wait-practice.ts` grows into the one practice controller. `play()` opens the mic and calls `transport.play()` in the same gesture when in tempo; `drillBar` and `replayAll` work in both modes. `index.ts` wires both sessions.
  - `fake-mic.ts` (e2e only) gains `follow(on)`, which emits frames on a timer at engine time with the transport's sounding note.
- `src/features/song/`
  - `TransportBar`: third mode, metronome and "Tiếng sáo" toggles in tempo, and play goes through the controller.
  - `use-transport-shortcuts`: the `3` key.
  - `WaitPanel`: mic card and live region in both modes; chips in Wait only.
  - New `HeadphoneHint.tsx` (a `Dialog`).
  - `ResultsSheet`: shows the on-time value.
- `src/content/i18n/{vi,en}.json` -- `song.mode.tempo`, `song.tempo.*`.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/timing/index.ts`, `src/core/scoring/{timed,tempo-run,metrics}.ts` (+ tests) -- align, timed evaluator, run reducer, on-time metric; every matrix row with numbers.
- [x] `src/core/schemas/settings.ts`, `src/adapters/storage/settings-repo.ts`, `data-model.md` (+ test) -- hint flag, merge defaults on read.
- [x] `src/app/audio-engine/engine.ts`, `src/app/transport/*` (+ tests) -- tempo mode, count-in, `ended`, `flute`, `beatAt`, `passNotes`, kept anchors.
- [x] `src/app/practice/*` (+ tests) -- timed session (wrap, drain, discard), snapshot mode and offsets, controller, fake-mic follow.
- [x] `src/features/song/*` (+ tests) -- mode switch, `3` key, hint, flute toggle, Results on-time.
- [x] `src/content/i18n/{vi,en}.json` -- strings.
- [x] `e2e/tempo-mode.spec.ts` -- Theo nhịp on a starter song with fake-mic follow: hint shown once, run finishes, Results show on-time %, history lists the tempo session after a reload.

**Acceptance Criteria:**
- Given a finished Theo nhịp run, when it ends, then one `PracticeSession` is stored with `mode: 'tempo'`, the snapshot's mic offset and `pctOnTime` (non-null when onsets exist), plus one valid `NoteResult` per run note, with `onsetMs` set where an onset was detected.
- Given `npm run check` and `npm run e2e`, then all pass.

## Implementation Notes

- `beatAt(t)` returns `{ beat, msPerBeat }`. `soundingNote(t)` was added for the e2e fake.
- Onset: the first frame inside the tolerance window that *starts* the winning pitch (the frame before it is silent or another note). The tail of a previous same-pitch note inside the window never hides a re-attack. A legato carry-over gets null.
- "Tiếng sáo" off only silences samples in Theo nhịp. Nghe always plays them, because the toggle shows only in Theo nhịp.
- The shared finished-run path moved to `app/practice/publish-results.ts`. `RunSaverDeps.device` is gone, because the offsets now ride in the snapshot.
- `wait-practice.ts` is the one controller. In Theo nhịp it calls `openMic()` and `transport.play()` in the same gesture; if the mic fails, the transport stops.
- The e2e fake plays the transport's sounding note shifted by the snapshot offset, so it proves the plumbing, not real-world accuracy.
- Risk to tune at a real-flute check: short notes need up to 90% coverage, so fast passages may grade strictly.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-11-29.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Theo nhịp starts the song before the mic opens; a permission prompt loses notes, which are saved as missed. A denied mic sounds a count-in on every play (blind, edge) | medium | Real: `play()` called `transport.play()` without awaiting `openMic()`. The mic open stays inside the gesture; the transport now starts when the mic is ready (the context is already resumed by `engine.start`). | patch |
| 2 | Onset window uses the live tempo; on-time verdict uses the snapshot tempo (blind, edge) | low | Real after a mid-run tempo change. One-line fix: use `snapshot.tempoPct` in both places. | patch |
| 3 | `isOnTime` uses `DEFAULT_SCORING_CONFIG`, not the run's config (blind) | low | The snapshot config is always the default today. The fix adds a parameter. | reject |
| 4 | Wrong / octave onsets count toward on-time (blind) | false | The spec and pitch-and-scoring define on-time over "notes with a detected onset", with no pitch condition. | reject |
| 5 | Play during the ~280 ms drain misplaces Results (blind, edge) | low | Real, but it needs a press within the drain window, and the fix adds branching. | reject |
| 6 | ✕ / Esc on the headphone hint starts playback (blind) | low | Treating ✕ as "OK" is a valid reading of "play continues after the choice". Changing it adds a new controller action. | reject |
| 7 | A Theo nhịp run with no onsets shows a bare "—" (blind) | low | Only an all-missed / all-legato run. A new string and branch. | reject |
| 8 | en "Tempo" mode label collides with the tempo stepper's accessible name (blind) | low | Real for screen readers. Direct string change. | patch |
| 9 | `tempoRunEndBeat` is a dead export (blind) | low | Unused; delete it. | patch |
| 10 | `flute` / `metronome` survive a song change (blind) | false | "For the session" means the app session; `metronome` has carried across loads since story 7. | reject |
| 11 | Snapshot re-read on each loop wrap; an offset change makes a false backward jump that discards the next pass (blind, edge) | medium | Real: `outputLatency` often reads 0 before output flows, so pass 2 can get a larger offset, and aligned time moves back. Keep the first pass's offsets across wraps. | patch |
| 12 | e2e never re-checks the hint after a reload (blind) | low | Persistence goes through the tested settings repo; it is an extra e2e step. | reject |
| 13 | Fake-mic follow timer never cleared (blind) | low | e2e build only; the page is discarded. | reject |
| 14 | Doc comments overclaim (publish-results mode check; WaitPanel "in Chờ") (blind) | false | A mode change clears `summary`, so the runId check covers it. The Theo nhịp session never sets `live`, so no per-note announcements occur. | reject |
| 15 | Tempo verdict mode not tested at the save site (verif-gap) | medium | Pre-verified. | patch |
| 16 | Space in Theo nhịp untested through the controller (verif-gap) | medium | Pre-verified. | patch |
| 17 | Live region untested in Theo nhịp (verif-gap) | medium | Pre-verified. | patch |
| 18 | `wrap()` discard branch (loop set mid-run) never runs (verif-gap) | medium | Pre-verified. | patch |
| 19 | Production `snapshot()` default mic offset untested (verif-gap) | medium | Pre-verified; the "Uncalibrated" matrix row is only checked on `micOffsetOf`. | patch |
| 20 | Chờ sessions now store outputLatency + baseLatency as micOffsetMs (verif-gap, other) | false | Matches the spec: the snapshot offset is the stored value, else the default, for every run. | reject |
| 21 | Onset counted when the winning pitch's first buffered frame has no predecessor (start of a pass) (edge) | low | Only a pitch held across a wrap into the same pitch. The fix carries frames across runs. | reject |
| 22 | micOffsetMs > 2000 ms outlives kept anchors (edge) | low | Unrealistic latency; the fix adds a clamp. | reject |
| 23 | `markSeen` before settings load overwrites offsets with defaults (edge) | false | `bootStorage` hydrates settings before the library, and Song renders only once the library has loaded. | reject |
| 24 | Legato note with a detection dropout gets a late onset (edge) | false | Follows the spec rule literally: a silent frame before the pitch makes it an onset. A dropout can't be told from a re-attack. | reject |
| 25 | e2e fake subtracts the offset outside `align()` (edge) | false | That simulates latency in the test fake; it isn't compensation. | reject |
| 26 | vi hint uses `{address}` instead of fixed "bạn" (edge) | false | AD-11 requires `{address}`; the default renders the spec text exactly. | reject |

## Design Notes

Frames are mapped to beats once, in the app layer, so the core never sees clocks. Tolerances in ms become beats using each frame's ms per beat. Seek stops playback in tempo mode, so while playing the only backward beat jump is a loop wrap. Coverage is the hop time of the qualifying frames inside [start, end).

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npm run e2e` -- expected: playback, wait-mode and tempo-mode specs green.

**Manual checks:**
- `npm run dev`: play a starter song in Theo nhịp at 75%. Check the hint, the count-in, live colours, the on-time % in Results and the history row.
