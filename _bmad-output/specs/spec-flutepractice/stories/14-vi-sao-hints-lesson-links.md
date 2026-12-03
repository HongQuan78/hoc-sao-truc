---
title: '"Vì sao?" hints with lesson links'
type: 'feature'
created: '2026-12-03'
status: 'done'
baseline_commit: '4631c5b7af6b05217450b60382fc79e01d4902dc'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/specs/spec-flutepractice/stories/13-remaining-nhac-ly-lessons.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After a Chờ or Theo nhịp run, a red, amber or ↑8 note only says that it was wrong, not why, and nothing leads the learner from a mistake to the Nhạc lý lesson that fixes it (CAP-11 unmet).

**Approach:** Tapping a non-green note opens a small "Vì sao?" hint for its recorded attempt: what was heard vs the target ("Bạn thổi Fa, bài cần Mi"), the played and target fingerings side by side with the differing holes circled, one tip, and "Học thêm: {lesson}". The tip and topic come from a new schema-validated `src/content/hints.json` keyed by `(NoteState, context)`; the topic resolves to the first lesson (suggested order) declaring it (AD-9). The Results sheet adds "Học thêm: Đếm phách" when % on time is low.

| State | Context (derived) | Topic → lesson |
|---|---|---|
| wrong | `holeCovered` / `holeOpened` (exactly one hole differs; params `{hole}`), `fingering` (several differ, or the played note has no fingering) | `staff.notes` → Mi, Fa, Sol |
| missed | `silent` (nothing detected) | `rhythm.values` → Nốt đen, nốt trắng |
| offpitch | `sharp` / `flat` (sign of centsFromTarget) | `technique.fingering` → Bấm lỗ & nửa lỗ |
| octave | `over` / `under` (measured above / below) | `notes.octave` → Tên nốt & quãng tám |
| Results | `pctOnTime < 70` (Theo nhịp only) | `rhythm.counting` → Đếm phách |

## Decisions (human, 2026-12-04)

- **Tap:** tapping a non-green recorded note opens the hint only; the cursor stays. Green and uncoloured notes keep tap-to-seek.
- **Keyboard:** `V` opens the hint for the cursor's note when playback is stopped (no-op on a green, unrecorded or rest position; ignored while typing in a field or when a dialog is open).
- **Surface:** a small centred dialog on `ui/Dialog`, with an opt-in close-on-backdrop prop (default unchanged), 20px diagrams.
- **Size:** keep the full spec (~2,300 tokens) as one goal.

## Boundaries & Constraints

**Always:**
- The hint explains the note's stored `NoteResult` (first attempt, later pass wins the drawn note — the same rule as the colouring); a note with no result or a `correct` result keeps today's tap-to-seek.
- Names use the learner's naming settings on sounding MIDI, like the sheet labels; tips use `{address}` and live only in the vi/en catalogs.
- Fingerings come from the run snapshot's profile chart. Holes are numbered from the blow hole, as in `FingeringDiagram`.
- Feedback is never colour-only: the hint shows the state's glyph + word (`NoteBadge`).
- A content test fails when a `(state, context)` pair is missing or duplicated, a topic resolves to no bundled lesson, or a tip key is missing from a catalog.
- Hint and Results sheet never stack; `Esc` and tapping outside close the hint.

**Never:**
- No Dexie or `NoteResult` change, no new route, no hints from the Results bar list or note-label long-press (later), no hint for the live (not yet recorded) attempt, no new lesson or topic, no points.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| One hole off | target E5 (`closed×3, open×3`), heard F5 (`closed×2, open×4`) on sáo Rê | "Bạn thổi Fa, bài cần Mi"; hole 3 circled on both diagrams; tip "…bịt lỗ 3" | N/A |
| Missed | `measuredMidi: null` | "Mình chưa nghe thấy nốt này, bài cần Mi"; target diagram only | N/A |
| Off range | heard note has no chart entry | Context `fingering`; played side says it is outside the flute's range | N/A |
| Lessons not loaded | lesson load pending or failed | Hint shows without the link | Failed load logs `content.schema` as today |
| Low on-time | Theo nhịp run, pctOnTime 55 | Results shows "Học thêm: Đếm phách" linking `#/lesson/dem-phach` | Chờ run (null) shows no link |
| Bad hints.json | invalid file | Content test fails; at runtime hints show without tip and link | `content.schema`, never thrown |

</frozen-after-approval>

## Code Map

- `src/features/song/SheetCanvas.tsx` -- `onTap` → `keyAtPoint` → `transport.seek`; branch here to open the hint. Badges layer is `aria-hidden`.
- `src/app/sheet/use-sheet-feedback.ts` -- `marksOf` (passless key `m:i`, `elementFor(`${key}:0`)`, later pass wins); extract a pure `resultAt(state, key): NoteResult | null` beside it and reuse it in `marksOf`.
- `src/app/practice/store.ts` -- `results`, `noteKeys`, `snapshot.profile` (tong, holes), `snapshot.mode`, `sheetOpen`, `summary.metrics.pctOnTime`.
- `src/app/content/fingering.ts` -- `loadChart(tong, holes)`; `core/music` `fingeringFor`, `naming`, `renderToken` usage as in `features/setup/TestNoteStep.tsx:78`.
- `src/core/lessons/{index,topics}.ts` -- add `lessonForTopic(lessons, topic)` (first in `bySuggestedOrder`); `app/content/lessons.ts` `loadLessons()` is cached.
- `src/core/schemas/` -- add `hints.ts` (`validateHints`, `HINT_CONTEXTS` per state) next to `lesson-content.ts`, using `validate.ts` combinators; export from `index.ts`.
- `src/ui/FingeringDiagram.tsx` -- add optional `marked?: readonly number[]` (0-based holes) drawing a ring; test in `fingering-diagram.test.tsx`.
- `src/ui/Dialog.tsx` -- backdrop click does not close today; add opt-in `closeOnBackdrop`.
- `src/features/song/use-transport-shortcuts.ts` -- window `keydown` handler for Song keys; add `V` (cursor note: `useTransportStore` `currentNoteKey`, stopped only).
- `src/features/song/ResultsSheet.tsx` -- on-time metric block (`results-ontime`); add the link under it.
- `src/content/i18n/{vi,en}.json` -- `song.results.*` neighbours; add `song.hint.*` and `hint.tip.*`.
- Tests: `features/song/song.test.tsx` mocks the renderer (`noteAtPoint`); `wait-mode.test.tsx` / `tempo-mode.test.tsx` seed practice results; `app/content/lessons.test.ts` is the content-test home.

## Tasks & Acceptance

**Execution:**
- [x] `src/content/hints.json`, `src/core/schemas/hints.ts` (+ test) -- `{ schemaVersion: 1, notes: [{ state, context, tipKey, topic }], onTime: { belowPct: 70, topic } }`; closed contexts per state -- AD-9 content
- [x] `src/core/hints/index.ts` (+ test) -- pure `hintFacts(result, chart)` → `{ state, context, params, playedEntry, targetEntry, differingHoles }`; `hintFor(facts, hints)` → `{ tipKey, topic }` -- covers the matrix rows
- [x] `src/core/lessons/index.ts` (+ test) -- `lessonForTopic`
- [x] `src/app/content/hints.ts` -- load + validate `hints.json` once; `content.schema` on failure
- [x] `src/ui/FingeringDiagram.tsx` -- `marked` rings
- [x] `src/ui/Dialog.tsx` (+ test) -- opt-in `closeOnBackdrop`
- [x] `src/features/song/WhyHint.tsx`, `SheetCanvas.tsx`, `SongScreen.tsx`, `use-transport-shortcuts.ts` -- hint dialog, tap opens it on non-green notes, `V` on the cursor's note when stopped
- [x] `src/features/song/ResultsSheet.tsx` -- low on-time link
- [x] `src/content/i18n/{vi,en}.json` -- hint chrome and the nine tips, warm EXPERIENCE voice
- [x] `src/app/content/lessons.test.ts` -- every pair present once, topics resolve, tip keys in both catalogs
- [x] `src/features/song/*.test.tsx` -- tap a wrong note opens the hint with names, circled hole, tip and link href; correct note still seeks; `V` when stopped opens it; Esc and backdrop close; Results link shown only below 70% in Theo nhịp

**Acceptance Criteria:**
- Given a finished Chờ run with one wrong note, when the learner taps it, then the hint names heard and target notes and "Học thêm: Mi, Fa, Sol" opens `#/lesson/mi-fa-sol`.
- Given any non-green recorded note of any state, when tapped, then a hint with a working lesson link opens (CAP-11 success).

## Implementation Notes

- Contexts: a hole's cover rank is open < half < closed. With exactly one differing hole, the played fingering covering it more than the target is `holeCovered` ("…cần mở lỗ {hole} ra"), less is `holeOpened` ("…cần bịt lỗ {hole}"). Off-pitch with null cents falls back to `measuredMidi − expectedMidi`; 0 counts as `sharp`. Octave with null `measuredMidi` counts as `over`.
- The played diagram shows only for `wrong` and `octave` (an off-pitch note is the target's own fingering; a missed one has none). A heard note the chart can't finger shows "Nốt {played} nằm ngoài tầm của sáo này" instead.
- `validateHints` itself rejects a missing or duplicated `(state, context)` pair, so a broken file at runtime means no tip and no link (`content.schema` recorded once by `app/content/hints.ts`).
- `resultAt` / `marksOf` share one pass (`drawnResults`); `hasHint(key)` (features/song) is the single "recorded and not correct" test used by tap, `V` and the open-hint guard.
- Hint state lives in `SongScreen` (`useWhyHint`): it refuses to open while the Results sheet is open and closes when the sheet opens or its note loses its result (a new run), so it never reappears by itself.
- "Small" dialog: `.dialog:has(.why-hint)` narrows the shared dialog to 440px; no new Dialog prop beyond `closeOnBackdrop` (backdrop test hook: `${testId}-backdrop`).
- The spec's "nine tips": the table has eight `(state, context)` pairs and the `onTime` shape has no tip key, so eight `hint.tip.*` keys ship plus `song.results.learnMore` for the Results link.
- Tapping a non-green note also opens the hint while a run is playing (the spec only limits `V` to stopped).
- Matrix rows "Lessons not loaded" and "Bad hints.json" are covered at UI level by `src/features/song/why-hint-fallback.test.tsx` (lessons pending / rejected; `bundledHints` null).
- Pre-existing: `src/App.test.tsx` "a song deep link … (unknown id: not found)" times out on this machine on the baseline commit too; unrelated to this story.

## Spec Change Log

## Review Triage Log

Review pass 1 (blind-hunter BH, edge-case-hunter EC, verification-gap VG):

| # | Finding | Verdict | Evidence / route |
|---|---------|---------|------------------|
| BH1 | Off-pitch tips roll the flute the wrong way | medium | Rolling out raises, rolling in lowers pitch; `hint.tip.sharp` says roll out, `hint.tip.flat` roll in; patch (swap in vi/en) |
| BH2 | Hole tips wrong when a hole is half-covered (Fa on sáo Rê; target half → "mở lỗ ra") | medium | `COVER` ranks half between open and closed, but tips say only "open"/"cover"; patch (copy: "more/less, as the diagram shows") |
| BH3 | Spec example (hole 3) does not match the bundled sáo Rê chart (hole 5) | low | Frozen matrix; fix edits this build's spec; reject (noted in Implementation Notes) |
| BH4 | `fingering` tip claims "differ in a few holes" when chart is missing or the note is out of range | low | No chart has equal non-octave fingerings, but no-chart / out-of-range reach the tip; direct copy fix; patch |
| BH5 | `wrong` with null `measuredMidi` → "Bạn thổi , bài…" | false | `held.ts:208` and `timed.ts:154` build `wrong` only from a measured pitch |
| BH6 | Names drop the octave | low | Spec requires the learner's naming settings, like the sheet labels; reject |
| BH7 | Missed tip is timing advice in Chờ | false | Chờ (`held.ts`) never records `missed`; only Theo nhịp (`timed.ts:104,156`) does |
| BH8a | vi `hint.tip.under` garbled ("nhanh hơi hơn") | low | Direct copy correction; patch |
| BH8b | en `song.hint.marked` "hole 3, 4, 5"; en `song.hint.heard` comma splice | low | Direct copy correction; patch |
| BH9 | Off-pitch 0 / null cents called sharp | false | Off-pitch is recorded only outside ±10c with cents (`held.ts`, `timed.ts:132`) |
| BH10 | Hint during a run undefined | low | Behaviour choice beyond the tap decision; surfaced to the human at presentation; reject |
| BH11 | Change/triage logs empty despite departures | false | Logs are filled by review; departures are in Implementation Notes |
| BH12 | `V` partly tested, undiscoverable | low | Typing/modifier guards are shared and tested for other keys; discoverability adds UI; reject (other-dialog guard: see VG4) |
| BH13 | `resultAt` rebuilds the map per store update | false | Practice store updates on results/advances, never per frame; O(notes) only while a hint is open |
| BH14 | "Học thêm" round-trip untested | low | Manual check in Verification; reject |
| BH15 | `useLearnMore` logs rejections as `content.schema`; stale lessons on topic change | false | Spec requires `content.schema` on failed load; `lessons` is the full list, not per topic |
| EC1 | Drag-select from inside the box to the backdrop closes the hint | low | Real on desktop but rare; fix adds mousedown tracking; reject |
| EC2 | `useLearnMore` re-records cached load errors on each open | low | Only with an invalid bundled lesson (content test fails first); fix adds state; reject |
| EC3 | 69.6% on time displays "70%" with the link | low | `onTimeTopic` compares unrounded; direct fix (round before compare); patch |
| EC4 | Tap on a note drawn green by the live attempt opens a red hint | false | `live` is set only for wrong/octave attempts (`store.ts` "latest wrong / octave attempt") |
| EC5 | `V` opens the hint while preparing or counting in | low | `use-transport-shortcuts.ts` checks only `playing`; store has `preparing`/`countingIn`; direct guard; patch |
| EC6 | Wrong note at exactly −50c rounds to the target name | maybe-false | Only at the inclusive 50c boundary; would be low; reject |
| VG1 | Bundled-path `recordErrorCode` for invalid hints.json untested | low | Pre-verified gap; patch (test) |
| VG2 | Failed lesson load not asserted to record `content.schema` | low | Pre-verified gap; patch (test) |
| VG3 | `hintFacts` fallbacks (null cents, 0 cents, null octave measure) untested | low | Pre-verified gap; patch (tests) |
| VG4 | `V` open-dialog guard masked by the Results guard in its only test | low | Pre-verified gap; patch (test with the headphone hint open) |

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, tests, build and bundle gate pass

**Manual checks:**
- Phone-width Chờ run with a fake mic: tap a red, an amber and an ↑8 note; follow one "Học thêm" link and come back to the song.
