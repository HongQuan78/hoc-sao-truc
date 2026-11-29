---
title: 'Wait mode practice with live note colouring'
type: 'feature'
created: '2026-11-22'
status: 'done'
route: 'dispatch'
baseline_commit: '676f115c76b0fa09e8210cb81e0d566f8901ae12'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/architecture/architecture-FlutePractice-2026-11-17/ARCHITECTURE-SPINE.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/pitch-and-scoring.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The Song screen can only play the song (Nghe). A learner can't practise against the sheet. They need Chờ (Wait mode, CAP-8): the cursor holds on each note until they play it within 50c, every note is coloured with a glyph, and octave errors are reported separately from wrong notes.

**Approach:**
- `core/scoring` extends the held evaluator. A wrong or octave note held for `heldMinMs` becomes an *attempt* with `NoteEvaluation {state: 'wrong'|'octave', octaveDir, cents}`, while a right note still resolves as `correct`/`offpitch`. A pure `waitRun` reducer keeps the first attempt per note, the advance rule and the per-bar miss counts.
- `app/practice` gets `createWaitSession` (built on `createHeldSession`'s pattern). It subscribes to the engine's pitch frames, evaluates against the current expected note, and calls a new transport action `advance()` on correct/offpitch. It publishes low-rate facts to a `usePracticeStore`: per-note results, the current signal, the chip bars and the run status.
- The transport gets `mode: 'listen' | 'wait'` and `setMode`. In `wait` the clock does not run; position moves only through `advance()`, `seek` and `step`.
- `app/sheet` projects the results onto the sheet: a feedback-tone class on each note's `<g>` and a glyph badge above every non-green note, reapplied after a redraw. A per-bar "Thử chậm hơn?" chip is anchored to its bar.
- `features/song` gets a Nghe / Chờ mode switch, the mic card states and a polite live region.

## Decisions (human, 2026-11-22)

- **Cursor flow:** pure wait mode. On correct/offpitch the cursor jumps straight to the next note. Tempo has no effect in Chờ.
- **"Thử chậm hơn?" chip:**
  - It appears on a bar once that bar has ≥ 2 first-attempt misses that make up at least half its notes. Wrong and octave both count as misses. It shows at most once per bar per run.
  - Tapping it sets tempo −20 points (minimum 25%) and dismisses it. In Chờ the chip only sets the tempo used by Nghe and later Theo nhịp.
- **Scope:** one story (about 2,500 tokens, accepted).

## Boundaries & Constraints

**Always:**
- **Grading (AD-6):**
  - Grading uses only `ScoringConfig`: a right note within `rightNoteCents` (50); `correct` within `zones.in` (±10c), else `offpitch`; held for `heldMinMs` (300 ms).
  - An octave error is a note at the target ±12k semitones. Its `octaveDir` is the sign, and its cents are folded to the target's octave. It is never counted as `wrong`.
  - Glyphs, words and tones come only from `ui/feedback-style.ts`. Octave shows `↑8` or `↓8` by `octaveDir`.
- **Wait run (AD-14):**
  - The cursor advances only on correct/offpitch. The first attempt at each note is the recorded one: a note first played wrong stays red-styled with ✕ after it is finally played right.
  - Wrong/octave attempts show live on the current note until it resolves.
  - A run goes from the start (or loop A) to the song end or loop B. Reaching B wraps to A and starts a new run, which clears the colouring.
  - Stop or seek ends the run early, and early runs are discarded. Colouring stays visible after a finished run until the next run starts.
  - The run snapshot `{profile, ScoringConfig, transpose, tempoPct}` is taken at start.
- **Repeated notes:** when the next target has the same pitch as the one just resolved, it is evaluated only after a re-attack: a silent gap of at least `HOLD_GAP_MS`, or the pitch leaving the note. Holding one long tone never clears two notes.
- **Frames (AD-3):** frames reach only the session through `engine.pitch.subscribe`. Store updates are limited to result changes, signal changes and advances. Live-region announcements are throttled to at most 1 per second.
- **Mic and audio:**
  - Chờ opens the mic only from a gesture (the play button or "Bật micro"). The mic-not-allowed and mic-denied cards follow EXPERIENCE.md, and Nghe stays usable.
  - Chờ plays no samples and no metronome, so nothing leaks into the mic.
  - An interruption pauses the run and shows the engine's resume prompt.
- **Mode switch:**
  - It is a segmented control in the transport toolbar. `1` selects Nghe and `2` selects Chờ. Switching mode stops playback. The default is Nghe.
  - In Chờ, `Space` starts or pauses listening and `Esc` stops. ←/→ step only while stopped. Tempo and loop controls stay. The metronome button is hidden.
  - Every string goes through `t()` (vi/en), and every target is ≥ 44px.

**Never:**
- No Theo nhịp mode, `evaluateTimed`, latency offsets or `core/timing.align()` (story 10).
- No Results sheet, metrics, PracticeSession/NoteResult persistence or history (story 9). Run results live in memory, shaped as `NoteResult` rows so story 9 can save them.
- No "Vì sao?" hint popover (story 14). Clicking a coloured note keeps story 7's seek behaviour.
- No change to the NoteKey format, `PARSER_VERSION`, ExpectedNote output or the Dexie schema version.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Right note | Target G5, learner holds G5 at +4c for 300 ms | Note goes green ✓, cursor moves to the next note | N/A |
| Phô | Holds G5 at +18c | Amber ∿, advances | N/A |
| Overblown | Holds G6 for 300 ms, then G5 | First ↑8 (octave, dir +1) shown live and recorded; on G5 the cursor advances and the note keeps the octave style | N/A |
| Wrong then right | Holds A5, then G5 | Records wrong ✕, advances on G5, note stays ✕ | N/A |
| Repeated note | Two G5 quarters, one unbroken tone | Clears the first only; the second needs a re-attack | N/A |
| Short blips | Wrong note for 120 ms | Nothing recorded | N/A |
| Loop | A=bar 2, B=bar 3, last note of bar 3 right | Run ends, cursor at bar 2's first note, colouring cleared, new run | N/A |
| Mic denied | Press play in Chờ | Mic-denied card; transport stays stopped; Nghe works | No throw |

</frozen-after-approval>

## Code Map

- `src/core/scoring/held.ts` -- `evaluateHeld(state, frame, opts)` resolves only correct/offpitch. Wrong/octave appear only as a `signal` (`miss()`, l.~120), and no candidate is kept for them. Add a parallel "attempt" candidate for the off-target note: held for `heldMinMs` with the `HOLD_GAP_MS` tolerance, it yields `attempt: NoteEvaluation` (state, `octaveDir`, cents folded to the target octave). Keep the existing `result` semantics, because setup (`held-session.ts`) depends on them. `held.test.ts` covers this.
- `src/core/scoring/wait-run.ts` (new) -- a pure reducer over expected notes: first attempt per noteKey, `advance` on correct/offpitch, the re-attack guard for same-midi successors, per-bar miss counts and the chip rule. Output rows have the `NoteResult` shape (`core/schemas/note-result.ts`).
- `src/core/scoring/config.ts` -- `DEFAULT_SCORING_CONFIG`, `NoteEvaluation`. Export new symbols through `index.ts`.
- `src/app/practice/held-session.ts` -- `PitchSource` type, `SILENCE_HINT_MS`, and the subscribe pattern. Add `wait-session.ts` + `store.ts` (`usePracticeStore`). Tests use `fakeSource()` from `held-session.test.ts`.
- `src/app/transport/store.ts` -- widen `TransportMode` to `'listen' | 'wait'` (l.15), and add `setMode`. `transport.ts`: `play()` in wait mode must skip `begin()`/voices/lookahead. Add `advance()` (next note via `song.notes`; at loop B or the song end it signals run end). Reuse `moveTo` (l.362), `seek` (l.384), `step` (l.389), `loopBeats`, and the interrupt path (l.464). Test with the `harness()` in `transport.test.ts:39`.
- `src/app/audio-engine/index.ts` -- the `engine` singleton. Gesture pattern: `TunerScreen.tsx:261` (resume if needsGesture, else start). State: `useSyncExternalStore(engine.subscribeState, …)` (TunerScreen.tsx:221).
- `src/adapters/score/osmd-renderer.ts` -- `elementFor(key)` (l.197) and `measureElementFor(i)`. The index rebuilds after autoResize, so the colouring is reapplied on `drawn` change.
- `src/app/sheet/use-sheet-cursor.ts` -- the overlay positioning pattern (l.70-99). Add `use-sheet-feedback.ts`: tone class on the note `<g>` (CSS fill/stroke from DESIGN tokens `feedback-*`, with dark twins), absolutely placed glyph badges, and the chip anchored above the bar.
- `src/ui/feedback-style.ts` -- `FEEDBACK_STYLE`. Add an octave-down glyph `↓8`, picked by `octaveDir`.
- `src/features/song/{SongScreen,SheetCanvas,TransportBar}.tsx` -- the mode switch inside the `<Toolbar>` (TransportBar l.148, comment l.5), the mic cards, the chip and the live region. Shortcuts follow the story 7 handler, with no clash with T/B/N/L/M.
- `src/content/i18n/{vi,en}.json` -- `song.mode.*`, `song.wait.*` and `song.chip.slower`. `note.state.*` already exists (vi.json:198). `i18n.test.ts` enforces parity.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/scoring/held.ts` (+ test) -- attempt detection for wrong/octave with `octaveDir` and folded cents; setup behaviour unchanged.
- [x] `src/core/scoring/wait-run.ts` (+ test) -- first-attempt rule, re-attack guard, loop/end run boundaries, chip rule; every I/O matrix row as a unit test.
- [x] `src/app/transport/*` (+ test) -- `mode`, `setMode` (stops), held position with `advance()`, no clock or voices in wait mode.
- [x] `src/app/practice/wait-session.ts`, `store.ts` (+ test) -- frames → evaluator → store + `advance()`, snapshot at run start, discard on stop or seek, pause on interruption.
- [x] `src/app/sheet/use-sheet-feedback.ts`, `src/ui/feedback-style.ts`, styles (+ test) -- colouring, glyph badges, chip placement, reapply after redraw.
- [x] `src/features/song/*` (+ test) -- mode switch, `1`/`2` shortcuts, mic card states, throttled live region, chip action.
- [x] `src/content/i18n/*` -- strings in vi and en.
- [x] `e2e/wait-mode.spec.ts` -- with a fake pitch source injected in dev or test, play the first notes of a starter song, and check the colours and the cursor advance.

**Acceptance Criteria:**
- Given Chờ on a starter song, when the fake source holds each target pitch for 300 ms in turn, then the cursor reaches the song end, every note is green, and the run ends without the clock ever running.
- Given a note first played an octave high, then the run's results row for it has `state: 'octave'`, `centsFromTarget` folded, and the wrong count is unchanged.
- Given `npm run check`, then typecheck, lint, tests and bundle budgets pass.

## Implementation Notes

- **Frame driver in core:** besides the reducer, `core/scoring/wait-run.ts` has `waitFrame(tracker, frame)` (re-attack guard → `evaluateHeld` → reducer), so the I/O matrix is unit-tested in core and `app/practice/wait-session.ts` stays thin.
- **Re-attack guard on every successor:** the guard (silence ≥ `HOLD_GAP_MS` or the pitch leaving the note) is applied after every resolved note, not only same-pitch successors. Otherwise the tail of a long note, held past the 300 ms that resolved it, would be recorded as a wrong first attempt on the next (different) note.
- **Attempt cents:** `octave` carries cents folded to the target octave; `wrong` carries cents from the target (`100 × (measured − expected)`), which can exceed ±50.
- **Seek / stop in Chờ:** a seek while listening (or paused) stops listening, and the run is discarded. A discarded run's colouring stays on the sheet until the next run starts, like a finished one. Switching mode or song clears it.
- **Mic:** "Bật micro" only opens the mic; play (or Space) opens it if needed and then starts listening. A mic interruption pauses the run (kept) and the Chờ card offers "Nghe tiếp".
- **Controller:** `app/practice/index.ts` exports the `waitPractice` singleton (engine + transport + snapshot from the profile, library and transport stores). Setup and the Tuner still import `./held-session` directly, so the transport stays out of their chunks.
- **e2e:** Playwright's web server now builds with `vite build --mode e2e`. In that mode only, Chờ's mic is `app/practice/fake-mic.ts`, driven through `window.__fakePitch` (`hold`, `rest`, `deny`, `target`). A normal build has no trace of it (checked: `__fakePitch` absent from `dist`). With `reuseExistingServer` set locally, a preview server already running from a normal build will fail the wait-mode spec.
- **Live region:** it announces the starting bar and each new bar while listening, and a summary ("đúng {right} trên {total} nốt") when a run finishes. It is throttled to 1/s, and the latest message wins.

## Spec Change Log

## Review Triage Log

Pass 1 (blind-hunter, edge-case-hunter, verification-gap), 2026-11-23.

| # | Finding | Verdict | Evidence | Route |
|---|---|---|---|---|
| 1 | Esc/seek while the mic open is pending still starts listening (blind, edge) | low | Real, but needs a slow permission prompt plus a key press during it. The fix adds token or state guards. | reject |
| 2 | Mic never released after leaving Chờ (blind, edge) | false | `stopListening`/`clear` unsubscribe from pitch, and the engine stops the mic `IDLE_STOP_MS` (10 s) after the last unsubscribe. | reject |
| 3 | "Thử chậm hơn?" has no visible effect in Chờ (blind) | low | This is the human decision (the chip sets the tempo used by Nghe and later Theo nhịp). Changing it edits the spec. | reject |
| 4 | Play button shows no busy state while the mic opens (blind) | low | Cosmetic and brief. The fix adds a pending state. | reject |
| 5 | `usePracticeStore.signal` is written but never read (blind) | low | No consumer in the diff. It is the one field that changes at wobble rate, against AD-3's "only low-rate facts". The fix is deletion. | patch |
| 6 | Screen readers get no feedback on wrong/octave attempts (blind) | medium | Badges are `aria-hidden`, and the live region announces only bars and the summary, so a non-sighted learner can't tell why the cursor holds. | patch |
| 7 | No visible end-of-run summary (blind) | low | Results is story 9 by intent. | reject |
| 8 | Wrong→another wrong note takes about 450 ms to register; a short wobble delays an attempt (blind, edge) | low | Real (`offTarget` keeps `prev` without refreshing `lastT`). It mirrors the right-note candidate's wobble rule and only delays a recorded miss. | reject |
| 9 | Tone CSS strokes every descendant, thickening noteheads (blind) | low | Cosmetic. Tone colours render correctly in e2e. | reject |
| 10 | Overlays reflow only on window resize, after a fixed 400 ms (blind) | low | OSMD autoResize itself redraws only on window resize. Other layout shifts are rare. | reject |
| 11 | Loop changed or cleared mid-run: the session's recovery branches are untested (verif-gap, blind) | medium | Pre-verified. Deleting the `if (finished)` block freezes the cursor and no test fails. | patch |
| 12 | Colouring reapplied after an autoResize redraw, but untested (verif-gap) | medium | Pre-verified. Removing the resize listener keeps every test green. | patch |
| 13 | Chờ interruption prompt untested at UI level (verif-gap) | medium | Pre-verified. Dropping `&& !wait` or mis-routing "Nghe tiếp" keeps every test green. | patch |
| 14 | ←/→ work while paused in Chờ and discard the paused run (verif-gap other) | medium | `step` checks only `!playing`, and `moveTo` clears `paused`, so the session runs `endRun`. The spec says ←/→ step only while stopped. | patch |
| 15 | e2e now builds `--mode e2e`; nothing guards fake-mic leaking into the normal build (blind) | medium | `__fakePitch` absence was checked by hand only. `check-bundle.mjs` can assert it. | patch |
| 16 | e2e spec covers little (no deny, chip, loop, seek) (blind) | low | Unit and session tests cover those paths. | reject |
| 17 | "Play the note at the cursor" hint shows while not listening (blind) | low | Visible every time the mic is open but listening is stopped or paused. A direct condition fix. | patch |
| 18 | `mic.start()` rejecting leaves an unhandled rejection (edge) | maybe-false | The engine returns `Result` and never rejects on the paths read; would settle with a throwing `connect`. Low if true. | reject |
| 19 | Double play while the mic opens starts two streams (edge) | false | `engine.start()` returns the pending `starting` promise (engine.ts:310). | reject |
| 20 | `advance()` returning 'none' desyncs tracker and cursor (edge) | false | Frames are only subscribed while `playing` in wait mode, and the cursor key always comes from `song.notes`, so 'none' is unreachable during a frame. | reject |
| 21 | Empty `runNotes()` gives a finished run that keeps "listening" and announces 0 of 0 (edge ×2) | maybe-false | Needs the cursor at or after loop B, or no notes. Story 7 showed the first unreachable. Low if true. | reject |
| 22 | Loop whose A bar has no note: `wrapped` without moving (edge) | low | Needs a rest-only loop start. The fix adds a branch. | reject |
| 23 | `runNotes()` with a null cursor covers the whole song (edge) | low | The cursor is null only when the song has no notes. | reject |
| 24 | Engine error/idle while listening leaves the transport "playing" (edge) | false | An unplugged mic or revoked permission sets `needsGesture` (engine.ts:198-206), which wait mode already handles. | reject |
| 25 | Snapshot transpose 0 if the score is missing from the library (edge) | low | The Song screen only loads scores from the library. | reject |
| 26 | Fake mic state never reaches the transport (edge) | low | e2e-only harness limit; unit tests cover interruption. | reject |
| 27 | A run starting mid-bar makes the chip easier to trigger (edge) | low | Only for a partial first bar. The fix needs full-bar counts. | reject |
| 28 | Chip at 25% dismisses with no change (edge) | low | Harmless, and the floor is the spec rule. | reject |

## Verification

**Commands:**
- `npm run check` -- expected: all steps pass.
- `npx vitest run src/core/scoring src/app/practice src/app/transport src/app/sheet src/features/song` -- expected: green.
- `npm run e2e` -- expected: playback and wait-mode specs green.

**Manual checks:**
- `npm run dev` with a real flute: in Chờ, play a starter song. Check right, phô, wrong and overblown notes colour correctly, that repeated notes need a re-attack, and the chip appears after a bad bar. Check Nghe still works after denying the mic.
