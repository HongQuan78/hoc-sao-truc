---
title: 'Nhạc lý lesson player and first lesson'
type: 'feature'
created: '2026-12-03'
status: 'done'
baseline_commit: '1bad7f88b8373c3feb378f226eaf8b2850601f21'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/_bmad-output/specs/spec-flutepractice/SPEC.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** `#/theory` and `#/lesson/:slug` are placeholders. CAP-12 needs a Theory home (four chapters, lesson cards with length and done/in-progress marks, a "Học tiếp" card), a Lesson player with four exercise types (Chọn đáp án, Thổi thử, Gõ nhịp, Nghe & nhận), saved progress, a no-mic fallback, and the first lesson "Mi, Fa, Sol".

**Approach:** Lessons are schema-validated JSON in `src/content/lessons/` (stable slug, chapter, order, minutes, closed `Topic` union, typed steps `explain | choose | play | tap | listen`, prose as i18n keys) per AD-9. A `features/theory` player runs the steps. Thổi thử runs on `createHeldSession`, and Gõ nhịp runs on a new `createTapSession` + `evaluateTap` (AD-6, AD-14). Progress goes to the existing `LessonProgress` table through a repo and a theory store. A small SVG staff component draws lesson notes without OSMD.

## Decisions (human, 2026-12-03)

- **Play octave (octave-fold, one shift per step — revised after review pass 1):** the staff shows written E4/F4/G4. Every note of a step (play targets and listen sounds) moves by the same number of octaves: the smallest shift (0, +12, +24 …) that puts all of them on the active flute's chart. Melodic order is therefore kept. The fingering of the shifted target is shown, and the short note states the real shift (one or two octaves higher). Only when no single shift fits does a play step fall back to choose.
- **Gõ nhịp:** build it in this story (tap session, `evaluateTap`, click/count-in, tap pad), proven by a test-only fixture lesson; "Mi, Fa, Sol" does not use it.
- **Theory home:** real lessons only. All four chapters are shown, and an empty chapter shows "Thêm bài học sẽ có sau".
- **Size:** keep the full spec (~2,300 tokens) as one goal.

## Boundaries & Constraints

**Always:**
- Behaviour follows the EXPERIENCE.md Theory rows, State Patterns and Flow 4. Keys: `Enter` = Tiếp, `1`–`4` = answer, `Space` = tap. Feedback uses glyph + word + colour via `ui/feedback-style.ts`. Every answer is a button.
- Play steps use the held evaluator unchanged: right note within 50c, octave errors reported separately, "Bỏ qua" always shown. With no mic (denied/unsupported/error), after "Bỏ qua", or after 8 s of silence, the step becomes a choose step with "Bật micro để thổi thử" and the lesson stays completable.
- Taps are graded early/on-time/late with `onTimeMs(tempoPct)` (±100 ms at 100%) after a one-bar count-in, with a visual pulse plus a click. `device.tapOffsetMs` is applied through `core/timing.align()`.
- Progress saves on every step change and on ✕ exit. A card shows "Đang học · bước n/m" or ✓. The update banner is suppressed while a lesson is open.
- All copy is in both i18n catalogs. A content test fails on an invalid lesson file or an unknown topic. Tone.js loads only on lesson routes, and the initial JS stays within budget (`npm run check`).

**Never:**
- No Dexie version bump (`LessonProgress` already exists in v1). No OSMD in lessons. No points, badges or locking. Do not build `hints.json`, the "Học thêm" links (story 14) or the remaining lessons (story 13). Do not change Wait-mode behaviour.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| First visit | no progress | "Học tiếp" suggests the first lesson in suggested order | N/A |
| Resume | progress step 3/6 | Card "Đang học · bước 3/6"; opening resumes at step 3 | N/A |
| Wrong choice | picks Mi for a Fa note | Shows the right answer + one-line why; retry allowed; no penalty | N/A |
| Play correct | holds the target within 50c ≥300 ms | Green ✓, Tiếp enabled | N/A |
| Play octave | holds the target ±12 | Octave glyph and word (↑8/↓8), retry | N/A |
| No mic / skip / 8 s silence | denied, "Bỏ qua", or silence | Step turns into a choose step with the mic note | N/A |
| Back | `←` on an exercise | Goes to the nearest earlier explain step; Tiếp returns to the furthest step reached | N/A |
| Tap | 2–4 bars after count-in | Each tap marked early/on-time/late; summary of on-time taps; retry | N/A |
| Unknown slug | `#/lesson/nope` | "Bài học không tồn tại" with a link back to Theory | Typed `content.*` error, no throw |
| Done | finish summary | ✓ on the card; summary links to "Luyện bài có nốt này: Trống cơm" | N/A |

</frozen-after-approval>

## Code Map

- `src/features/theory/{TheoryScreen,LessonScreen}.tsx` -- placeholders to replace; LessonScreen already uses `TopBar variant="close"`
- `src/app/router/routes.ts`, `src/App.tsx` -- routes, lazy chunks, hideNav and the `N` shortcut already exist; no change expected
- `src/adapters/storage/db.ts` -- `LessonProgress: 'lessonId'` in `SCHEMA_V1`; `toWriteError`/`toStorageError`
- `src/adapters/storage/practice-repo.ts`, `settings-repo.ts` -- repo pattern to copy (validate on write, skip invalid on read, `Result`)
- `src/core/schemas/lesson-progress.ts` -- `LessonProgress`, `validateLessonProgress` (exists)
- `src/core/schemas/{validate,song-content}.ts`, `index.ts` -- combinators plus the schema pattern; add `lesson-content.ts`
- `src/app/content/songs.ts` -- lazy `import.meta.glob` loader with slug = filename check; copy it for lessons
- `src/app/stores/settings-store.ts` (`update`), `pwa-store.ts` (lesson-active flag), `profile-store.ts` (`useActiveProfile`)
- `src/app/content/fingering.ts` `loadChart`; `src/core/music` `rangeOf`, `inRange`, `fingeringFor`, `naming`
- `src/app/practice/held-session.ts` -- `createHeldSession`, `SILENCE_HINT_MS`; extend `HeldStatus` to carry the octave/wrong `attempt` (Calibration keeps working)
- `src/core/scoring/{held,timed,config}.ts` -- held evaluator; `onTimeMs`; add `tap.ts` (`evaluateTap`, `TapTiming`)
- `src/core/timing/index.ts` -- `countInClicks`, `secondsPerBeat`, `align`
- `src/adapters/audio/voices.ts` `createVoices`; `src/app/transport/samples.ts` `sampleUrls`; `engine.startOutput/holdOutput`
- `src/features/tuner/TunerScreen.tsx` (~221–330) -- engine state, mic error, `MicDeniedHelp` pattern
- `src/ui/{FingeringDiagram,NoteBadge,BreathRibbon,feedback-style}.tsx/ts`; `src/features/tuner/use-tuner-loop.ts` -- mini ribbon loop
- `git stash@{0}` ("story-12 implementation pass 1") -- the first full implementation (passed `npm run check`); restore it with `git stash pop` and rework it per Design Notes → Rework rather than rewriting from scratch
- `src/app/practice/fake-mic.ts` -- `createFakeMic` for tests; `src/app/i18n/i18n.test.ts` catalog parity

## Tasks & Acceptance

**Execution:**
- [x] `src/core/lessons/topics.ts`, `src/core/schemas/lesson-content.ts` (+ barrel) -- `Topic` union, `ChapterId`, `Lesson`/`LessonStep` types, `validateLesson` -- AD-9
- [x] `src/content/lessons/mi-fa-sol.json` -- the lesson with 4–8 steps, ending with a step that hides the note names -- shipped content
- [x] `src/app/content/lessons.ts` -- `loadLessons()`, `lessonBySlug`, `lessonLoaders()` -- validated loading
- [x] `src/adapters/storage/lesson-repo.ts`, `src/app/stores/theory-store.ts` -- get/put progress, `resumeStep`, `markDone` -- persistence
- [x] `src/core/scoring/tap.ts`, `src/app/practice/tap-session.ts`, `held-session.ts` -- tap grading and session; octave attempt in status -- AD-6/AD-14
- [x] `src/app/theory/lesson-audio.ts` -- lazy voices: `playNotes`, a click/count-in scheduler and the transport clock for taps -- features can't import adapters
- [x] `src/ui/MiniStaff.tsx` -- SVG treble staff with tappable notes and optional names -- no OSMD
- [x] `src/features/theory/*` -- TheoryScreen, LessonScreen, stepper and one component per step type, plus fallback logic -- UI
- [x] `src/content/i18n/{vi,en}.json` -- `theory.*`, `lesson.*` and lesson prose keys
- [x] Tests: `core/schemas` (lesson validation), `app/content/lessons.test.ts` (all files valid, slug = file name, topics known, `play` range fallback), `lesson-repo` (fake-indexeddb), `core/scoring/tap.test.ts`, `tap-session.test.ts`, `features/theory/theory.test.tsx` (matrix rows with fake mic: resume, wrong choice, octave, skip fallback, back, done)

**Acceptance Criteria:**
- Given a learner who leaves "Mi, Fa, Sol" at step 3, when they reload and open Nhạc lý, then "Học tiếp" shows that lesson at step 3/n and resumes there.
- Given the mic is denied, when the learner runs "Mi, Fa, Sol" end to end, then every play step is answered by choice and the lesson ends marked done.
- Given the active profile changes tông, when a play step opens, then the fingering and target match that flute.

## Implementation Notes

- `play` steps carry `targets` (1–4 written notes, played in order) so the final step can ask for Mi, Fa, Sol on a bare staff; when degraded, the choose question walks the same targets with `fallbackChoices`.
- Octave fold lives in `core/lessons` (`octaveShift` / `stepShift`): one shift per step, the smallest k·12 (k ≥ 0) that puts every sounding note of the step on the chart with a fingering. A play step is playable only if such a shift exists; no active profile also means choose. Staff playback uses written + shift, else written + 12.
- Tap window: `onTimeMs(tapTempoPct(bpm))` with `TAP_REFERENCE_BPM = 100` as the 100% reference (±100 ms at ≥ 100 bpm, ±167 ms at 60 bpm). A tap more than 3 windows from every free onset is ignored as stray.
- `ui/feedback-style` gained the `TapTiming` vocabulary (« Sớm, ✓ Đúng nhịp, » Muộn; amber / green per DESIGN.md rhythm pad).
- `HeldStatus.attempt` is the latest wrong/octave hold, kept until the next attempt (Calibration and the setup test note ignore it).
- `pwa-store` has a separate `lessonActive` flag (set by LessonScreen); `practiceActive` is still unset by anything.
- `app/theory/lesson-audio` imports `adapters/audio/voices` dynamically (Tone stays in the lazy `tone` chunk, reached only from Song and Lesson) and holds a playback lease while a lesson is open, released on exit. Clicks are silent if samples fail; the visual pulse still runs.
- Finished lessons reopen at step 0 and keep ✓; `saveStep` never clears `done`.
- "Mi, Fa, Sol" is `order: 2` in the staff chapter, per the EXPERIENCE.md lesson slice (lesson 1 arrives in story 13), so its card reads "Bài 2".
- The Gõ nhịp fixture (`src/test-fixtures/lessons/tap-drill.json`) reuses player i18n keys, so no test-only copy ships in the catalogs; `theory.test.tsx` injects it through the loader.
- Not done here: the manual phone-width run with a real sáo and with the mic blocked.

## Spec Change Log

## Review Triage Log

Review pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG, orchestrator OR):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| VG1 | MiniStaff draws every note an octave too high | high | `E4 = 3*7+2` is E3 under `floor(midi/12)-1` octaves; `staffPosition(64)` = 7, not 0; patch + `MiniStaff.test.ts` |
| VG2 | `saveStep` keeping `done` untested | low | No test reopens a done lesson then saves; patch (test) |
| VG3 | Per-step save not tested apart from exit save | low | Resume test only reads storage after unmount; patch (assert before unmount) |
| VG4 | TapStep's real `tapOffsetMs` untested in UI | low | UI test uses default 0; patch (test) |
| VG5 | Multi-target play step: Tiếp gating untested | low | Mic-denied test never asserts disabled mid-step; patch (test) |
| VG-o1 / BH6a / EC3 | TapStep leaks run/poll if unmounted while `startPattern` is pending | medium | Cleanup runs with `run.current === null`; poll later calls `onComplete`; patch (alive guard) |
| VG-o2 | `lesson-audio` untested | low | `t0` = beat 0 time by inspection (k = beatsPerBar); test needs audio mocking; reject |
| BH1 / BH2 / EC13 | Per-note octave fold breaks melodic order; "sounds an octave higher" note is wrong | high | sáo Sol: Mi→76, Sol→67; sáo Fa: Mi→88, Sol→79; listen answer "Cao hơn" becomes wrong; the per-note reading comes from the frozen Decision → intent_gap |
| BH3 / EC6 / EC7 | Lesson deep link right after reload starts at step 0, then overwrites saved progress | medium | `load()` with `db === null` sets `loaded: true`; `startStep` read once; patch (`loaded` only after a real read or a definite storage failure) |
| BH4 | Fallback question on "Thổi thử Mi" shows the answer under the staff | medium | Choose mode renders `LessonStaff` with `showNames ?? true`; patch (hide names in choose mode) |
| BH5 | No way to re-enable the mic after fallback | low | Spec: the step becomes choose; re-enable adds branches; reject |
| BH6b | Count-in tap near the downbeat graded "Sớm" | false | A tap before onset 0 within 3 windows is early by definition; farther taps are stray |
| BH7 | Tap step solved whatever the score | low | Matches EXPERIENCE "no score penalty"; reject |
| BH8 | Nghe & nhận has no path without sound; answers work before playing | low | Samples precached; the staff shows after the answer; fix adds branches; reject |
| BH9 | Replaying a finished lesson can't be resumed | low | Implementation choice (finished reopen at 0, ✓ kept); rare; reject |
| BH10 | Save failures never shown to the learner | maybe-false | Would need to check whether the app-level storage banner covers `storage.write`; if not, low; reject |
| BH11 / EC11 / EC12 / EC14 | Schema misses rules: duplicate options, listen `notes` optional, unbounded bpm | low | Direct one-line guards; listen `notes` required per "never hearing alone"; patch. Flats drawn as sharps: no flats in content yet; reject |
| BH12 / EC10 | Replays overlap | low | `playNotes` never stops the previous sequence; patch (`stopAll` before scheduling) |
| BH13 | Key-hint line omits ← and shows Space on every step | low | Cosmetic; reject |
| BH14 | Missing tests (tông change mid-lesson, replay done lesson) | low | AC3 is "when a play step opens"; the others are rejected above; reject |
| EC1 / EC2 | Failed voices chunk import leaves `loading` rejected forever; TapStep stuck in countIn | medium | `void loading.then(...)` skips reset on rejection; unhandled; patch (try/catch → `Result`, `finally` reset) |
| EC4 | Retry: taps during the await graded against the old session | low | `session.current` not cleared in `start()`; one line; patch |
| EC5 | `finished()` uses raw clock while taps are aligned | low | Positive offset cuts the last window; one line; patch |
| EC8 | Back to a non-explain step 0 disables Tiếp | low | Shipped content starts with explain; reject |
| EC9 | Tông change mid-step leaves mic mode with nothing listening | low | Settings is not reachable inside a lesson; reject |
| OR1 | Resume test flaky under full-suite load (1 of 4 runs) | low | Default `findBy` timeout under parallel load; patch (longer timeout) |

Review pass 2 (blind-hunter BH2, edge-case-hunter EC2, verification-gap VG2, orchestrator OR):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| VG2-o / EC2-1 / BH2-1 | Cold deep link to a play step locks it into choose mode | medium | `bootStorage` sets `db` before it loads settings and profiles; `theory-store.loaded` can be true while `useActiveProfile()` is null; `PlayStep` picks `mode` once in `useState`; patch (LessonScreen also waits for profile and settings `loaded`) |
| VG2-1 | ListenStep / tappable staff use of the step shift untested at the component | low | Tests never read `playNotes` call args; patch (assert args on sáo Fa and sáo Sol) |
| VG2-2 | Storage-failed path (`issue` set, no db) untested | low | No test sets `issue`; patch (test lesson and Theory home render) |
| VG2-3 / BH2-9 | TapStep unmount-during-start guard and retry reset untested | low | Only one tap test, with no unmount or retry; patch (deferred `startPattern` mock, retry case) |
| EC2-2 | A late tap on the last onset (beyond the window, within stray range) is counted missed | low | `endS` = last onset + window, while the grader accepts up to `STRAY_WINDOWS` windows; one line; patch |
| EC2-3 | Onsets closer than 2 windows mis-assign taps | low | Content is authored and tested; adds a guard; reject |
| EC2-4 | Suspended AudioContext mid-run leaves the tap step running | low | Rare iOS interruption; fix adds branches; reject |
| EC2-5 / BH2-10 | Holding Enter on the pad repeats taps | low | Pad `onKeyDown` lacks an `e.repeat` check; one line; patch |
| EC2-6 / BH2-8 | Tap step gives no notice when clicks fail; its `catch` is unreachable | low | Design note: clicks silent, pulse still runs; reject |
| EC2-7 | Opening a lesson and leaving at once marks it "Đang học" | low | Exit save writes step 0 for an untouched lesson; common peek; small condition; patch (skip the exit save when nothing moved and no row exists) |
| BH2-2 | Fallback note always blames the mic | low | EXPERIENCE gives one note; per-reason text adds branches; reject |
| BH2-3 | Theory home hides content-load errors | low | Bundled content is validated by the content test; reject |
| BH2-4 | Not-found and broken file share `content.schema` | low | Adds an error code; reject |
| BH2-5 | Unchecked content rules (order unique, answer note, listen notes = sound) | low | Authored content covered by tests; reject |
| BH2-6 | Progress lost while storage is unavailable | carried | carried: BH10 row, maybe-false, reject |
| BH2-7 | lesson-audio keeps voices and clock after the engine recreates its context | maybe-false | Would need to check whether `engine.startOutput` ever replaces the AudioContext; if it does, medium; defer |
| BH2-11 | EN copy: "Continue … Continue"; Vietnamese "tông" in `theory.chapter.keys` | low | Baseline EN catalog has no "tông"; direct text fix; patch |
| BH2-12a | An all-done chapter shows ✓ and "Thêm bài học sẽ có sau" | false | EXPERIENCE State Patterns specifies exactly that pair |
| BH2-12b | Tap timeline dots are unlabelled list items | low | Screen readers announce an empty list; direct fix (label or `aria-hidden`); patch |
| BH2-13 | Spec carries stale notes (stash pop, BH10) | low | The fix edits this build's spec; reject |
| OR2 | Resume test races: Enter fired before the player's key listener is attached | low | Failure at the `stepIndex()` = 1 assert, not a timeout; passive effect not yet flushed after `findBy`; patch (flush effects in `openLesson`) |
| OR3 | `App.test.tsx` song deep-link test flaky (about 1 in 3 full runs) | maybe-false | Test and `App.tsx` untouched; would need baseline runs to tell whether the added suite load causes it; CI harm medium; defer |

## Design Notes

Choose options can be note names (rendered with the user's naming settings) or i18n labels. A play step carries `fallbackChoices` (midis) used when it degrades to choose. "Back" keeps `furthestStep` in memory; only `currentStep` is persisted. Tap pattern: a list of onset beats plus `bpm` and `beatsPerBar`. The tap window is `onTimeMs` at the step's tempo relative to its 100% reference.

### Rework after review pass 1

Apply to the stashed pass-1 code (see Review Triage Log for evidence):

- **Fold (Decision):** replace per-note `soundingTarget` with a per-step `octaveShift(notes, chart)` in `core/lessons`: the smallest k·12 (k ≥ 0) that puts every note of the step on the chart, or null if none. The step's play targets, listen sounds and tappable staff notes all use it. The octave note text states the shift (one or two octaves). The content test asserts, on every shipped chart, that each step's sounding notes keep the written order and intervals.
- **MiniStaff:** the diatonic index of E4 is `4*7+2`. Add `src/ui/MiniStaff.test.ts` (64→0, 65→1, 67→2, 60→−2).
- **Cold-load resume:** `theory-store.loaded` turns true only after a real DB read or a definite storage failure, not while `db` is still booting. A deep link after a reload then resumes at the saved step.
- **Fallback answer:** in choose mode, a play step's staff hides note names.
- **TapStep:** clear `session.current` at the start of `start()`. After `await startPattern`, stop the run and return if the step has unmounted. A rejected `startPattern` returns to `idle`. `finished()` compares the aligned clock.
- **lesson-audio:** a failed voices import or creation resolves to an `Err` and resets `loading`. `playNotes` stops the previous sequence before scheduling.
- **Schema:** choose/listen options must be distinct, listen `notes` is required, and tap `bpm` must be 40–200.
- **Tests:**
  - stored step asserted before unmount;
  - reopening a done lesson and leaving keeps ✓;
  - Tiếp stays disabled until every target of a multi-target play step is answered;
  - the Gõ nhịp UI test uses a non-zero `tapOffsetMs`;
  - listen and readAll order on sáo Sol and sáo Fa;
  - longer `findBy` timeouts in `theory.test.tsx` (flaky under full-suite load).

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, tests, build and bundle gate pass

**Manual checks:**
- On a phone-width viewport, run "Mi, Fa, Sol" with a real sáo, then again with the mic blocked.
