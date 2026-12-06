---
title: 'Import hardening and MIDI engraving'
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: 'e0e31283ee3589aca0d76c3eb00a4bad6cd2c23f'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Two story-5 deferred items are unproven: that the `.mxl` inflate cap holds when an archive under-declares `originalSize`, and the library store's soft fallbacks when the ExpectedNote cache write fails (CAP-3). MIDI-converted scores (CAP-4, story 11) engrave badly: triplets have `<time-modification>` but no bracket, and notes are split greedily longest-first, ignoring beats, so syncopations and compound meters (6/8) hide the beat.

**Approach:** Add tests for the import cases, changing code only where a test fails. In `core/midi/musicxml.ts`, write notes and rests by standard engraving rules that keep the beat visible (dotted beats in compound meters), and add `<tuplet>` start/stop to triplet groups.

**Decisions (human, 2026-12-06, after review pass 1):**
- Notes: a note starting on a beat may be one dotted value even if it crosses the next beat (dotted quarter on beats 1 or 3 in 4/4, on any beat in 2/4 and 3/4). In 4/4 a note must not hide the middle of the bar, except a half note on beat 2. Off-beat notes still split at the beat.
- Rests are stricter than notes: no dotted rests in simple meters, and rests always show the middle of a 4/4 bar. In compound meters, dotted rests for whole beats are fine.
- Triplets: a triplet group lasting two beats and starting on beat 1 or 3 of a 4/4 bar stays whole (one bracket over three quarter-triplets). Brackets always close at a beat, so they never cross a beat in 6/8.
- The lying-archive test uses a payload above the 20 MB cap (25 MB).

## Boundaries & Constraints

**Always:** Conversion stays a pure function in `core/midi` (AD-5); the output still round-trips through `parseScore` to the same pitches, start beats and lengths. Ties still join every split piece of one note. Existing tests pass.

**Never:** No change to quantising, track pick, key/time guess, the Import dialog, schemas or Dexie. No beaming, no stems. No CRC check or own zip parser in `mxl-unzip.ts` unless the new tests show a lying archive gets past `import.badFile`. No re-conversion of MIDI songs already saved.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Lying `.mxl` | 25 MB `song.xml` zipped, central-directory size patched to 100 | `unzipMxl` never yields more than the declared 100 bytes; `readScoreFile` gives `import.badFile` | Truncated XML is malformed → `import.badFile` |
| Cache write fails on save | `ExpectedNote.bulkPut` rejects during `saveImport` | Score saved in DB and store, `ok`; no cached rows; `storage.write` recorded; later `expectedNotes` rebuilds and caches | N/A |
| Cache write fails on rebuild | Cache miss, `bulkPut` rejects in `expectedNotes` | Returns `ok` with the rebuilt rows; error code recorded | N/A |
| 4/4 off-beat | notes 0–0.5, 0.5–1.5, 1.5–2 quarters | middle note = eighth ~ eighth across beat 2 | N/A |
| 4/4 on-beat dotted | note 0–1.5; 2–3.5; 1–2.5 | dotted quarter; dotted quarter; quarter ~ eighth (would hide mid-bar) | N/A |
| 4/4 mid-bar | note 1–3; 1–4; 0–3 | half; quarter ~ half; dotted half | N/A |
| 3/4, 2/4 | 3/4 note 1–2.5; 2/4 note 0–1.5 | dotted quarter; dotted quarter | N/A |
| 6/8 | note 0.5–2 quarters; note 0–3 | quarter ~ eighth (tie at the dotted-quarter beat); dotted half | N/A |
| 9/8, 12/8 | note spanning 3 or 4 beats | dotted half ~ dotted quarter; dotted half ~ dotted half | N/A |
| Rests, simple | 4/4 gaps 0.5–2; 0–3; 1–3; 2–4; 3/4 gap 1–3 | eighth + quarter; half + quarter; quarter + quarter; half; quarter + quarter. Never a dotted rest | Empty bar stays `<rest measure="yes"/>` |
| Rests, compound | 12/8 gap 0–3 quarters | dotted half rest | N/A |
| Triplets in a beat | triplet grid: 3 eighth-triplets, or quarter-triplet + eighth-triplet | `<tuplet type="start" bracket="yes"/>` first, `<tuplet type="stop"/>` last, in `<notations>` with any ties | A group cut short closes on its last triplet piece (start and stop on one note if alone) |
| Quarter-triplets, 4/4 | three quarter-triplets from beat 1 (or 3) | quarter3[ quarter3 quarter3] — one bracket, no ties | Not on beat 1/3 → split at the beat as other notes |
| Triplets, 6/8 | triplet grid in 6/8 | no bracket crosses the dotted-quarter beat | N/A |

</frozen-after-approval>

## Code Map

- `src/core/midi/musicxml.ts` -- `toMusicXml`, `pieces` (greedy; keep as the inside-a-beat fallback), `VALUES`, `noteXml`, `divisionScale`, inner `rest()` helper.
- `src/core/midi/midi.test.ts` -- `roundTrip()`, `notes()`, `song()` helpers; add engraving cases here.
- `src/adapters/score/mxl-unzip.ts` -- cap checks `info.originalSize` before `unzipSync`; fflate 0.8.3 allocates exactly `originalSize` (central directory, header offset 24) and truncates silently (confirmed by experiment).
- `src/adapters/score/score.test.ts` -- `mxl-unzip` describe; `MAX_FILE_BYTES`, `fakeFile`.
- `src/app/stores/library-store.ts` -- `saveImport`, `expectedNotes` soft paths. No change expected.
- `src/app/library/library.test.ts` -- fake-indexeddb setup, `prepareDraft`, `db()`, `recentErrorCodes`.
- `src/core/musicxml/parse.ts` -- reads only `<tied>` from `<notations>`; no parser change.

## Tasks & Acceptance

**Execution:**
- [x] `src/adapters/score/score.test.ts` -- lying-archive test per the matrix: real payload > `MAX_INFLATED_BYTES`, zip < `MAX_FILE_BYTES`; assert any `ok` value is ≤ 100 chars (do not require `ok`), and `readScoreFile` → `import.badFile`.
- [x] `src/app/library/library.test.ts` -- the two fallback tests with `vi.spyOn(db().ExpectedNote, 'bulkPut').mockRejectedValueOnce(...)`.
- [x] `src/core/midi/musicxml.ts` -- beat length, integer-beat `divisionScale`, the note/rest splitter and tuplet marking per Design Notes; add `[4/3, 'half', 0, true]` to `VALUES`.
- [x] `src/core/midi/midi.test.ts` -- one case per engraving matrix row (token sequences of type/dots/triplet/tie/tuplet); a 6/8 line on the triplet grid asserting `<divisions>6</divisions>`; a rule check over several meters (4/4, 3/4, 6/8) that every note piece that starts off a beat ends by the next beat and every rest piece in a simple meter has no dot; round trips for a syncopated 4/4, a 6/8 and a triplet line.

**Acceptance Criteria:**
- Given any MIDI line, when converted, then off-beat pieces never cross a beat, on-beat pieces follow the Decisions, and no simple-meter rest is dotted.
- Given a converted triplet line, when shown on the Song screen in a real browser, then OSMD draws a "3" bracket over each group and the sheet renders without error.

## Design Notes

Beat `B`: compound (`beats % 3 === 0 && beats > 3`) → 3/beatType, else 1/beatType. Bar length stays `beats·4/beatType` quarters (pass 1 bug: not `beats·B`). `divisionScale` makes `B` an integer number of divisions.

Splitting a bar-relative segment `[s, e)`: off a beat → cut at the next beat (or `e`), write with `pieces()` (rests in simple meters: no dotted values). On a beat → write the longest allowed single non-triplet value `v ≤ e − s`, then continue; if none, write one beat with `pieces()`. Allowed:
- notes: `v = k·B`, or `v = 1.5·B` (dotted beat, simple meters only). In 4/4 (beats 4, simple) a piece crossing `2B` is allowed only if it starts at 0, or is a half starting at `B` that ends the segment.
- rests: compound → `v = k·B`; simple → `v = k·B` only when starting at 0 or (4/4) at `2B`, never crossing `2B` in 4/4; otherwise one beat.

Quarter-triplet spans (4/4 simple, triplet grid): for `[0, 2B)` and `[2B, 4B)`, if every note/rest boundary inside lies on a multiple of 2/3 quarter and one is not on a beat, do not cut at the middle beat; write the span with `pieces()` (half-triplet available).

Tuplets: walk a bar's entries tracking bar position; a triplet piece opens a group; close it when the position is a multiple of a quarter or of `B` (but not at the middle beat inside a quarter-triplet span), before a non-triplet piece, or at the bar end.

Lying archive: the cap is checked on the declared size and fflate never allocates more, so memory is bounded; the truncated text is malformed → `import.badFile`. A truncation that stays well-formed only drops data after the root element, so no CRC check.

## Verification

**Commands:**
- `npx vitest run src/core/midi src/adapters/score src/app/library` -- expected: pass
- `npm run check` -- expected: pass

**Manual checks:**
- Run the app, import a syncopated 4/4 MIDI (with dotted quarters), a 6/8 MIDI and a 4/4 triplet MIDI with quarter-triplets (built with a scratch script), and screenshot the Song screen: beats visible, one "3" bracket per group, no render errors.

## Implementation Notes

- Import hardening: both new test groups passed with no code change (`mxl-unzip.ts`, `library-store.ts` untouched). With the 25 MB lying archive, fflate gives back at most the declared 100 bytes, and the cut-off XML is `import.badFile`.
- `pieces()` takes `{ dots, halfTriplet }`. Rests in simple meters use `dots: false`. The half-triplet is offered only inside a quarter-triplet span, so it can't turn up as a lone `half3` in 6/8 or other meters.
- In 4/4, quarter-triplet spans are found from the bar's clipped note boundaries, on a grid of 2B/3 divisions (2/3 of a quarter in x/4). Inside a span, a rest is a triplet rest under the same bracket.
- Manual check (AC 2): generated a syncopated 4/4 line, a 6/8 line and a 4/4 line with quarter-triplets using `toMusicXml`, imported them as MusicXML in Chromium (Playwright, production build) and screenshotted the Song screen. No page errors. One "3" bracket per group, including three quarter-triplets over beats 1–2. Dotted quarters on beats, ties at beats.

## Spec Change Log

- Review pass 1 (2026-12-06). Trigger: findings 1–3 (intent gap: strict beat splitting wrote on-beat dotted quarters as quarter~eighth, ignored the 4/4 mid-bar, dotted rests, split quarter-triplets across beats), plus 4–7. Amended: human Decisions in the frozen block, matrix rows, Design Notes splitter/rest/quarter-triplet/tuplet rules, tests (on-beat check, 6/8 triplet grid with `<divisions>`, 25 MB archive). Avoids: the pass-1 state where readable dotted rhythms became tied pairs and brackets crossed beats. KEEP from pass 1 (patch at `C:\Users\quanhvo\AppData\Local\Temp\claude\s\802361030060\scratchpad\story23-pass1-src.patch`; read it, reuse what is kept, do not apply it whole): both library fallback tests as written; the lying-archive test's central-directory patch loop; the `engraveXml` and `engraving()` token helpers; the bar-entry structure (`Entry`, collect then mark tuplets then serialise, `noteXml` taking an entry with ties and tuplets in one `<notations>`); integer-beat `divisionScale`; the round-trip tests.

## Review Triage Log

Pass 1 (2026-12-05). Pass-1 code reverted on the intent gap; backup patch kept outside the repo.

| # | Layer | Finding | Verdict | Evidence / route |
|---|-------|---------|---------|------------------|
| 1 | blind, own | Strict beat splitting writes a dotted quarter on beat 1 in 4/4 as quarter~eighth; the middle of a 4/4 bar is never shown (dotted half from beat 2) | high | Follows the frozen Approach "split every note and rest along beat boundaries"; standard engraving allows on-beat dotted values. intent_gap |
| 2 | blind | Rests follow note rules: dotted rests in simple meter, a half rest on beat 2 hides beat 3 | medium | Same frozen rule. intent_gap (grouped with 1) |
| 3 | blind | Three quarter-triplets across beats 1–2 in 4/4 become two brackets with a tied pair | medium | Test locks `quarter3[ eighth3~] eighth3[ quarter3]`; beat splitting from frozen Approach. intent_gap (grouped with 1) |
| 4 | blind, edge | Tuplet groups close on group-relative whole quarters, not on beat/position: brackets cross the dotted beat in 6/8 on the triplet grid; crossing eighth-triplets become tied 16th-triplets | medium | Probed by edge layer (6/8 `eighth3[ 16th3~ 16th3 eighth3]`). Design Notes rule; re-derive with the gap answer |
| 5 | blind | Lying-archive payload (5 MB) is under the 20 MB cap, so the test would pass with no cap | medium | True; matrix row says 5 MB. Raise above the cap on re-derivation (needs matrix amendment) |
| 6 | verification-gap | Beat-crossing test skips pieces that start on a beat; `parsed` unused | medium | Pre-verified. Re-derive with an on-beat assertion |
| 7 | verification-gap | New `divisionScale` never exercised where it differs (6/8, 12/8 at 3 steps) | medium | Pre-verified. Re-derive with a 6/8 triplet-grid case and a `<divisions>` check |
| 8 | blind | Lying-archive test asserts `r.ok === true`, locking silent truncation | low | Real but harmless; drop the assertion on re-derivation |
| 9 | blind | `spy.mockRestore()` not in `finally` | low | Leaks only if the awaited call throws, which the store never does (AD-12). Rejected |
| 10 | blind | Rebuild-failure test doesn't check later caching or stale rows | low | Save-failure test covers later caching. Rejected |
| 11 | blind | Greedy leftovers inside a beat (`eighth~ 32nd3[]`, lone `16th3[]`) | low | Only on 12-step grids no UI offers. Rejected |
| 12 | blind | 5/8, 7/8 not grouped 2+2+3; 6/4, 6/2 compound untested | low | Odd meters were already ungrouped before; rare. Rejected |
| 13 | blind | AC 2 (OSMD "3" bracket in a real browser) unverified | medium | True; manual check to be done before present |
| 14 | blind | Code Map out of date | low | Fix edits the spec. Rejected |
| 15 | edge | `storage.write` in fallback tests recorded from an untraced place | false | `failed(cached)` in `expectedNotes` and `recordErrorCode` in `saveImport` record it |

Pass 2 (2026-12-06). Row 13 settled: the browser check was done (Implementation Notes, screenshots).

| # | Layer | Finding | Verdict | Evidence / route |
|---|-------|---------|---------|------------------|
| 16 | verification-gap | `halfTriplet` filter (half3 only inside 4/4 spans) has no test; flipping its default passes all tests | medium | Pre-verified by mutation run. patch: 6/8 and 2/2 triplet-grid cases asserting no `half3` |
| 17 | blind, edge | 12/8 never keeps the bar middle visible: note or rest from beat 2 written as one dotted half crossing beat 3 | medium | `fourFour` is `beats === 4 && !compound`; compound rests have no position rule. Probed `quarter. Rhalf. quarter.`. patch: apply the middle rule to 12/8 too (the compound 4/4), notes and rests |
| 18 | edge | Compound meters allow dotted rests of partial beats (6/8 rest 0.75–1.5 → `Reighth.`) | medium | Decision allows dotted rests only for whole beats; `opts.dots = kind === 'note' \|\| m.compound`. patch: rests never take dotted values from `pieces()` |
| 19 | blind | Off-beat leftovers are written longest-first: 4/4 rest 0.25–1 → `Reighth R16th`, covering the half-beat | low | `pieces()` greedy in the off-beat branch. patch: write off-beat parts shortest-first |
| 20 | blind, edge | `fourFour` also turns on spans for 4/2, 4/8 (probe 4/2 `half~ quarter3[ half3]`) | low | Real; Decision is about 4/4. patch: spans only when the beat is a quarter |
| 21 | blind | Random rule check skips on-beat rests and the half-must-end-segment condition, and never compares the round trip | medium | True (`if (w.rest \|\| w.length < beat) continue`; only `parsed.ok`). patch: check rest rules and compare parsed notes with the input |
| 22 | blind | No dotted whole: full 12/8 bar is `half.~ half.` | low | Frozen matrix row approves `dotted half ~ dotted half`. Rejected (conflicts with approved matrix) |
| 23 | blind | Rebuild-failure test doesn't prove old rows survive; Promise mock isn't a real IDB error | low | carried: row 10 (rejected) |
| 24 | blind | Lying archive covers one shape (local header honest, no container lie), and is slow | low | fflate reads only the central directory (confirmed); container uses the same `inflateEntry`; 0.3–0.6 s. Rejected |
| 25 | edge | 6/8 on the triplet grid: off-beat triplet run gives `quarter~ eighth3[]`; a bracket can span 1.5 quarters | low | Triplet grid in 6/8 is unusual (compound already divides in three); fix needs new splitting. Rejected |
| 26 | edge | 6/2, 6/1: beat longer than any value, no dotted beat | low | Very rare meters. Rejected |
| 27 | blind | 2/4 three quarter-triplets across the bar still split into two brackets | low | Decision covers 4/4 only. Rejected; noted to the human |
| 28 | blind | Spec has a machine-local temp path, loop counter not bumped, stale row 13 | low | Fix edits the spec; no loopback happened so the counter is right. Rejected |
