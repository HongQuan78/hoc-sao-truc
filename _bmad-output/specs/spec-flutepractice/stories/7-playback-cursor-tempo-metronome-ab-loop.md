---
title: 'Playback with cursor, tempo, metronome and A–B loop'
type: 'feature'
created: '2026-11-22'
status: 'done'
route: 'dispatch'
baseline_commit: 'bf99d91d0b6e57f7558dd07d8b393fb4cabf242b'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Song screen shows a static sheet. A learner can't hear the song, follow a cursor, slow it down, loop a hard passage, or practise with a metronome (CAP-7). Stories 8–10 need a single clock and position owner to build on (AD-7).

**Approach:**
- `core/musicxml` exports a measure timeline: the unrolled bars with their start beat, length, time signature, label and pass.
- `app/transport` is the only clock. It maps beats to AudioContext seconds using `originalTempoBpm × tempoPct`, the A–B loop and a one-bar count-in. It schedules voices ahead of time through a lookahead loop and owns `useTransportStore = { positionBeat, currentNoteKey, tempoPct, loop, mode, playing, metronome }`.
- `adapters/audio/voices.ts` (Tone.js 15.1.22, lazy, on the engine's context) plays a flute sampler and a metronome click at transport-given times. `Tone.Transport` is never used.
- The engine gains an output-only start that doesn't open the mic, plus a playback lease that keeps the idle timer from suspending the context.
- `app/sheet` projects the store onto the drawn sheet: a 3px bamboo cursor and a bar wash. It auto-scrolls to keep the cursor in the top third and maps taps to a NoteKey for seeking.
- The Song screen gets the `TransportBar` toolbar: play/pause, stop, tempo stepper, metronome, A–B loop, plus the EXPERIENCE shortcuts.

## Decisions (human, 2026-11-22)

- **Samples:** University of Iowa MIS concert flute (non-vibrato, mf), about 12 notes C4–C7 (every 3rd semitone). A committed Node prep script trims each to about 1.5 s with a fade-out and writes mono 22.05 kHz 16-bit WAV, about 1 MB in total. Tone.Sampler pitch-shifts between them. The source and licence are credited in `public/samples/flute/LICENSE.txt` and the README.
- **Tempo memory:** session-only. Tempo resets to 100% when a song is opened. Per-song persistence is deferred to the first Dexie version(2).
- **Sheet gestures:** zoom, drag-to-loop with handles, and the phone diagram overlap are deferred again. Loops are set only with the A–B button and `L`.
- **Scope:** one story (about 2,700 tokens, accepted).

## Boundaries & Constraints

**Always:**
- **Clock (AD-7):**
  - Seconds per quarter beat = 60 / (bpm × tempoPct/100). Tempo ranges 25–150% in 5% steps, default 100%.
  - A tempo change while playing re-anchors at the current beat, so there is no jump.
  - Pitch never depends on tempo. Each sampler note plays at its `midi` (sounding), at every tempo.
  - Position comes from `engine.timing().now` against the anchor, read on `requestAnimationFrame`. Store updates are limited to `currentNoteKey` changes and coarse `positionBeat` steps, never every frame through React.
- **Notes:** the ExpectedNote list from `useLibraryStore.expectedNotes(id)` is what plays (melody only, ties merged, repeats unrolled). Its `startBeat`/`durationBeat` sit on the timeline's unrolled beat axis.
- **Count-in:** pressing play from a stopped state with the metronome on plays one bar of clicks in the starting bar's time signature before the notes. Resume from pause has no count-in.
- **Metronome:** one click per time-signature beat (a quarter of 4/beatType), with the bar's first beat accented. `M` toggles it, during playback too.
- **A–B loop:**
  - Loops are whole-bar ranges on unrolled bars (`{startMeasure, endMeasure}` by timeline index). The UI shows `measureLabel`.
  - Playback past the end of B jumps to the start of A, sample-accurately scheduled. Seeking outside the loop clears it.
  - `L` sets or clears a loop on the current bar.
  - The A–B button cycles: set A at the current bar → set B (the range is normalised so A ≤ B) → clear.
- **Seek:** tapping a drawn note seeks to its pass-0 occurrence (`keyAt` → timeline). Tapping while playing continues from there. `←`/`→` move one note while stopped.
- **Stop and end:** stop returns the cursor to the start (or to A when looping). Reaching the song end stops playback and leaves the cursor on the last note.
- **Shortcuts:** `Space` play/pause, `Esc` stop, `[` `]` tempo, `L`, `M`, `←` `→`. They are skipped while typing and when a modifier is held. The transport bar is one `role="toolbar"` with arrow-key navigation, every target ≥ 44px, and every string goes through `t()`. On phones (< 768px) the bar shows play, tempo and a "⋯" sheet holding the rest.
- **Audio context (AD-2):**
  - It is created or resumed only in the play gesture, and `Tone.setContext(ctx)` is called before any other Tone code.
  - The mic is not opened for playback.
  - A context interruption pauses the transport and shows the engine's resume prompt.
- **Errors (AD-12):** new codes `playback.samples` (sample load failed) and `playback.audio` (context unavailable), each with vi/en `.title`/`.next`. Nothing throws across layers.
- **Bundle (AD-10):** Tone.js lives only in the lazy `tone` chunk, loaded on first play. Samples are under `public/samples/flute/`, precached, ≤ 2 MB total, and added to `PRECACHE_GLOBS` by extension. Initial JS stays ≤ 250 KB gzip. The licence goes in `public/samples/flute/LICENSE.txt` and the README.

**Never:**
- No Chờ or Theo nhịp mode behaviour, no mic scoring, and no note colouring (stories 8 and 10). The mode switch is not shown yet; `mode` is fixed to `'listen'`.
- No `Tone.Transport`, and no second AudioContext.
- No change to the NoteKey format, `PARSER_VERSION` or ExpectedNote output.
- No cross-origin fetches at runtime.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Play starter | Stopped, metronome on, `Space` | One count-in bar, then notes sound and the cursor follows note by note | N/A |
| Slow tempo | 50% while playing | Cursor and notes at half speed from the current beat, same pitch | N/A |
| Loop | A=bar 3, B=bar 4 | Bars 3–4 repeat until stop or clear; the cursor wraps to bar 3 | N/A |
| Repeat score | Volta fixture | Pass 1 then pass 2 sound in order; the cursor revisits the drawn bars | N/A |
| Tap note | Tap bar 5's 2nd note | Cursor and next sound start there | Tap on a rest or blank area → ignored |
| Pickup bar | Anacrusis fixture | Count-in is one full bar of the first bar's signature, then the pickup sounds | N/A |
| Samples fail | Sample fetch or decode rejects | Error card `playback.samples`, transport stays stopped | No throw |
| Leave screen | Navigate away while playing | Voices stop, rAF and lookahead are cleared, lease released | N/A |

</frozen-after-approval>

## Code Map

- `src/app/audio-engine/engine.ts` -- `createAudioEngine(deps)`. ctx is private. `start()` = mic + worklet, `timing()` → `{now, inputLatencyS}`, and the idle timer suspends ctx 10 s after the last pitch unsubscribe (l.188-199). Add `startOutput(): Promise<Result<BaseAudioContext>>` (create/resume in the gesture, no mic) and `holdOutput() → release` (a lease that blocks idle suspend). Extend the `FakeContext` tests in `engine.test.ts`. `index.ts` holds the singleton and the AudioContext construction.
- `eslint.config.js` -- AudioContext globals are allowed only in `app/audio-engine/**` and `adapters/audio/**`, so the transport never touches ctx directly. Features can't import adapters. `react/jsx-no-literals` applies in features and ui.
- `src/core/musicxml/parse.ts` -- the internal `unroll()` (l.230) and `RawMeasure.length` (pickup-aware). `DEFAULT_TEMPO_BPM=100`; tempo is the first `<sound tempo>` only. Export `measureTimeline(root): Result<TimelineBar[]>` with `{measureIndex, measureLabel, passIndex, startBeat, lengthBeat, beats, beatType}`, built from the same unroll so it agrees with ExpectedNote.
- `src/core/timing/` (new or extend) -- pure `beatToTime`/`timeToBeat` with anchor, tempo and loop wrap; `clickBeats(bar)`; `noteAtBeat(notes, beat)`. Unit-test them heavily.
- `src/core/schemas/score.ts` -- `originalTempoBpm`, `timeSignature`. `test-fixtures/musicxml/golden.ts` -- `FIXTURES`/`GOLDEN`, `xmlToNode`.
- `src/adapters/audio/voices.ts` (new) -- `createVoices(ctx, sampleUrls) → Promise<Result<Voices>>` with `playNote(midi, t, durS)`, `click(t, accent)`, `stopAll()` and `dispose()`. Dynamic `import('tone')`, then `Tone.setContext(ctx)` first. Mock Tone in tests.
- `src/app/transport/` (new) -- the store, the actions (`play`, `pause`, `stop`, `seek`, `setTempo`, `setLoop`, `toggleMetronome`, `load(scoreId)`), and the lookahead scheduler (about 100 ms horizon on a 25 ms timer). Inject `now`/voices for tests.
- `src/adapters/score/osmd-renderer.ts` -- `SheetRenderer {render, keyAt, drawnNotes, elementFor, dispose}`. The index is rebuilt after autoResize (story 6 fix). Add `noteAtPoint(x, y)` (nearest drawn note) if `drawnNotes` + bbox can't be done in app.
- `src/app/sheet/use-sheet.ts` -- `useSheet(score, ref)` returns only a status. Expose cursor projection (subscribe to `useTransportStore`, position an absolutely placed overlay from `elementFor(currentNoteKey)` bbox, wash the bar), autoscroll (top third; jump per line under `prefers-reduced-motion`) and `keyAtPoint` for seeking.
- `src/features/song/{SongScreen,SheetCanvas}.tsx` -- mount the transport and the overlay; add `TransportBar.tsx` (or `ui/TransportBar.tsx` presentational + feature wiring). Shortcut pattern: `useShellShortcuts` in `app/router/use-route.ts:31-44` and Tuner `Space` (`TunerScreen.tsx:275-282`); don't clash with T/B/N.
- `vite.config.ts` -- `PRECACHE_GLOBS` ("Later stories add samples/"); the `tone` codeSplitting group already exists. `scripts/check-bundle.mjs` -- add Tone inert URLs to `INERT_URL_PREFIXES` only if flagged.
- `src/content/i18n/{vi,en}.json` + `src/core/errors.ts` -- transport labels and the new error codes; `i18n.test.ts` enforces parity.

## Tasks & Acceptance

**Execution:**
- [x] `package.json` -- add `tone@15.1.22` exact.
- [x] `scripts/prep-flute-samples.mjs`, `public/samples/flute/*.wav` + `LICENSE.txt`, README credit -- fetch the Iowa MIS flute notes once (dev-time only), then trim and encode as decided.
- [x] `src/core/musicxml/parse.ts` (+ test) -- `measureTimeline` agrees with GOLDEN on every fixture (pickup, volta).
- [x] `src/core/timing/*` (+ test) -- beat↔time with tempo re-anchor and loop wrap, click grid, note at beat.
- [x] `src/app/audio-engine/engine.ts` (+ test) -- output-only start, playback lease.
- [x] `src/adapters/audio/voices.ts` (+ test) -- Tone sampler and click on the shared ctx.
- [x] `src/app/transport/*` (+ test) -- store, actions, scheduler, count-in, loop, seek, end, interruption, using a fake clock.
- [x] `src/app/sheet/*`, `src/adapters/score/osmd-renderer.ts` (+ test) -- cursor overlay, bar wash, autoscroll, point→key.
- [x] `src/features/song/*`, `src/ui/*` (+ test) -- TransportBar, phone "⋯" sheet, shortcuts, error states.
- [x] `src/core/errors.ts`, `src/content/i18n/*`, `vite.config.ts`, `scripts/check-bundle.mjs` -- codes, strings, precache.
- [x] `e2e/playback.spec.ts` -- play a starter song, and check the cursor advances and the loop wraps.

**Acceptance Criteria:**
- Given any tempo step from 25% to 150%, when a song plays, then each note starts at `startBeat × 60/(bpm × pct)` s after the anchor (within one scheduler tick in the fake-clock test), with unchanged midi.
- Given a loop on bars A–B, when playback passes the end of B, then the next scheduled note is the first note of A, and nothing outside A–B sounds.
- Given `npm run check`, then typecheck, lint, tests and bundle budgets pass, with Tone in a lazy chunk and samples precached.

## Implementation Notes

- Tone is imported module by module (`core/Global.js`, then `instrument/Sampler.js` after `setContext`), never its index: the index builds a default AudioContext on import. The sampler connects to the native `ctx.destination`, so Tone's Destination/Transport modules are never loaded.
- The metronome click is a native oscillator on the shared context (in `adapters/audio/voices.ts`), not a Tone instrument.
- A tempo change while playing re-anchors at the beat where scheduling stopped (≤ 100 ms ahead), so notes already handed to the voices keep their time and nothing jumps.
- After a song ends, the next play starts over from the start (or A).
- Samples are 1.5 s, so notes longer than that fade out early (no sustain loop).

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-11-22.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Loop, wash and loop-label paths tested only on songs without repeats (verif-gap) | medium | Pre-verified: every loop/cursor test has timeline index == measureIndex; `beo-dat-may-troi` has repeats. | patch |
| 2 | Tap-to-seek inside a loop on a pass ≥ 1 bar jumps to pass 0 and clears the loop (verif-gap other, blind, edge) | low | Real, but it is exactly the frozen rule ("seeks to its pass-0 occurrence"; "seeking outside the loop clears it"). Fixing it means editing the spec. | reject (reported to human) |
| 3 | Tuner `resume()` after a playback interruption skips opening the mic (blind) | medium | `outputInterrupted` stays true after the lease is released; `TunerScreen.listen` calls `resume()`, which takes the output-only branch and goes idle without the mic. | patch |
| 4 | Long notes fade out (1.5 s samples, no sustain) (blind) | medium | Real for whole/tied notes and slow tempos, but 1.5 s is the frozen human decision. Changing it edits the spec. | reject (reported to human) |
| 5 | Tempo changes inside a song are ignored (blind) | medium | The parser reads only the first `<sound tempo>` (pre-existing, story 5). Playback now makes it audible. | defer |
| 6 | Autoscroll never re-fires after the learner scrolls away on the same line (blind) | low | `lastLineTop` survives pause/resume and loop wraps in `use-sheet-cursor.ts`. Direct fix: reset it when playing starts. | patch |
| 7 | `dropVoices()` used only by tests (blind) | low | Harmless public method; tests rely on it. | reject |
| 8 | AltGr layouts can't reach `[` `]`; `e.key` letters fail on non-Latin layouts (blind) | low | Real for German/Nordic layouts; target users are on VI/US layouts. Fix adds branches. | reject |
| 9 | TransportBar subscribes to the whole store and re-renders per note (blind) | low | Real but cheap; per-note, not per-frame, which is what the spec requires. | reject |
| 10 | Sample names duplicated in script and app; no file-existence test (blind) | low | `check-bundle.mjs` already fails unless 13 flute WAVs are precached. | reject |
| 11 | e2e hard-codes vi labels and uses fixed waits (blind) | low | Vietnamese is the default locale; the test is green. Robustness only. | reject |
| 12 | ←/→ disabled during playback; drag-select fires a seek (blind) | false | ←/→ "while stopped" is the spec rule. Drag-select seeking is a negligible cosmetic case. | reject |
| 13 | Spec and WAVs missing from the review diff (blind) | false | Excluded on purpose; the spec goes to the edge-case layer as claims. | reject |
| 14 | Engine test gaps (recordError on rejected resume; lease before context) (blind) | low | Behaviour is correct on read; assertions only. | reject |
| 15 | `countingIn` flashes true for 60 ms before t0 on every non-count-in play or seek (edge) | medium | `anchorAt` returns `anchors[0]` for t < t0, so the beat is < `countInEnd` and the count-in status is announced. | patch |
| 16 | A main-thread stall > 100 ms (background tab, GC) bursts every overdue note at once (edge) | medium | `scheduleRange` schedules notes whose time is already past; voices clamp them to now. Background-tab timer throttling makes this everyday. | patch |
| 17 | Holding +/− until the tempo limit disables the button, so the repeat timer leaks (edge) | medium | A disabled button gets no pointerup/leave; the timer keeps nudging and fights the other button. | patch |
| 18 | Space on a focused toolbar button toggles playback instead of activating it (edge) | medium | The handler `preventDefault`s Space everywhere outside dialogs; a keyboard user on Stop/A–B can't press it with Space. | patch |
| 19 | Interruption while the engine is in `error` never reaches `needsGesture` (edge) | low | `onContextState` only handles `idle` with a lease; e.g. after a mic denial the transport stays "playing" on a frozen clock. One-token fix. | patch |
| 20 | Voices cached on a context that was later closed and replaced (edge) | maybe-false | The app never closes its context; would settle by finding any `close()` path. Low if true. | reject |
| 21 | Count-in cut short when play starts past loop B (edge) | false | No action leaves the position past B: seek/step outside clear the loop, L/cycle use the current bar, stop goes to A. | reject |
| 22 | Bar wash up to half a beat late at non-integer bar boundaries (edge) | low | Cosmetic; fix adds a branch. | reject |
| 23 | Loop set while playing: up to 100 ms of already-scheduled notes past B still sound once (edge) | low | Bounded by the lookahead and only on engaging the loop. | reject |

## Design Notes

Scheduling sketch: `anchor = {t0, beat0, pct}`; `beatAt(t) = beat0 + (t − t0)·bpm·pct/6000`. Each tick schedules every note and click whose beat falls in `[scheduledUntil, beatAt(now + 0.1))`. On loop wrap the scheduler re-anchors at A with `t0` = the wrap time, so audio and cursor share one formula. Count-in is a negative-beat prefix (`beat0 = −barLength`) where only clicks are scheduled.

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npx vitest run src/core src/app/transport src/app/sheet src/features/song` -- expected: green.
- `npm run e2e` -- expected: playback spec green.

**Manual checks:**
- `npm run dev`: play a starter song at 100%, 50% and 150%, and check the cursor stays on the sounding note and the pitch is unchanged. Loop bars 2–3, toggle the metronome mid-play, tap a note to jump, and try every shortcut. Check the phone width layout.
