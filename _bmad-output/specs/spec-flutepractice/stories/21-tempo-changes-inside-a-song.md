---
title: 'Tempo changes inside a song'
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: 'ba53004a82bfaa068bb7f80c862192373bda330c'
route: 'dispatch'
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The parser reads only the first `<sound tempo>` in the document (story 5), and the transport plays the whole song at that one bpm (story 7). A song whose tempo changes plays at the wrong speed after the change, in both Nghe (CAP-7) and Theo nhịp (CAP-9).

**Approach:** The parser builds a tempo map: every `<sound tempo>` and `<metronome>` mark, placed on the unrolled quarter-beat axis. The transport starts a new anchor wherever playback crosses a tempo point, so audio, cursor, metronome and Tempo-mode scoring all follow the map. The tempo % scales the whole map.

## Boundaries & Constraints

**Always:** Keep core pure (AD-1). The beat axis does not change: ExpectedNote and TimelineBar beats stay the same, so `PARSER_VERSION` stays 1 and stored notes stay valid. Build the map from the same `readScore`/unroll as the notes. Tempo % multiplies every map tempo; 100% plays the written tempos. Existing golden, transport and Tempo-mode tests pass unchanged.

**Never:** No gradual tempo changes (accel./rit. text or wedges): changes are steps only. No change to MIDI import (its converter still writes one tempo). No change to the Score schema or to stored rows. No tempo readout in the UI.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| No marks | Score without tempo marks | Map `[{beat 0, bpm 100}]` | N/A |
| Late first mark | First mark at bar 3 | Its bpm also covers beats before it (point at beat 0); `meta.tempoBpm` = that bpm, as today | N/A |
| Metronome units | `<beat-unit>` half / eighth / dotted quarter, per-minute "c. 120" | Quarter bpm = per-minute × unit length in quarters (dotted length: ×1.5 for one dot, ×1.75 for two — factor 2 − 0.5^dots; human decision 2026-12-05); leading number parsed | Unparseable, non-positive, metric modulation (two beat-units) or outside 20–400 → mark ignored |
| Sound + metronome together | One `<direction>` has metronome ♩=100 and `<sound tempo="90">` | 90 (the sound value is the playback value) | N/A |
| Mid-bar mark | Direction after 2 beats of notes (or with `<offset>`) | Point at bar start + cursor, clamped into the bar; a `<direction>` `<offset>` moves the point only with `sound="yes"`, a `<sound>` element's own `<offset>` always does (human decision 2026-12-05) | N/A |
| Repeats | Mark inside a repeated section | Point emitted on every pass; a tempo carries on in play order until the next mark | N/A |
| Duplicates | Same bpm as the tempo in force, or two marks at one beat | Redundant points dropped; at one beat the later mark in document order wins (part 1 before other parts) | N/A |
| Playback crosses a point | Playing at any tempo %, loop or not | Notes and clicks after the point sound at the new tempo; a note spanning it lasts its map length | N/A |
| Count-in | Play from a beat with a point at or before it | Count-in clicks at the tempo in force at the start beat | N/A |
| Loop wrap | Loop A in a slower section than B | The wrapped segment uses the tempo in force at A | N/A |

</frozen-after-approval>

## Code Map

- `src/core/musicxml/parse.ts` -- `readMeasures` (cursor, divisions, `<direction>`s are currently skipped by `default:`), `readScore`, `unroll`, `measureTimeline` (offset loop to mirror), `parseScore` (`tempo` from first `<sound>` at l.414). `DEFAULT_TEMPO_BPM`, `roundBeat`, `num`.
- `src/core/musicxml/index.ts` -- `export * from './parse'`, so new exports need no change.
- `src/core/timing/index.ts` -- `Anchor {t0, beat0, bpm, pct}`, `beatToTime`, `timeToBeat`, `wrapAnchor` (copies `a.bpm`), `reanchorAtBeat`. Pure maths lives here.
- `src/app/transport/transport.ts` -- `LoadedSong.bpm`; anchors made in `begin` (l.336), `moveTo` (l.451), `tick` (wrap l.271, end l.277); `scheduleRange` note duration `durBeat * spb` (l.235); `beatAt` already gives per-anchor `msPerBeat` (Tempo mode reads it, so scoring needs no change).
- `src/app/transport/index.ts` -- `loadSong` builds `LoadedSong` from `score.originalTempoBpm` + `measureTimeline`.
- `src/app/transport/transport.test.ts` -- harness `loadFrom` (l.31) builds a LoadedSong from a fixture; reuse it.
- `src/test-fixtures/musicxml/golden.ts` + `*.musicxml` -- `GOLDEN` table (`tempoBpm` per fixture); `src/core/musicxml/parse.test.ts` iterates it.
- Do not change: `core/scoring/*`, `app/practice/*` (they already use `BeatAt.msPerBeat` per frame), `Score` schema, `library-store`/`starters` (`originalTempoBpm` = `meta.tempoBpm`, unchanged semantics).

## Tasks & Acceptance

**Execution:**
- [x] `src/core/musicxml/parse.ts` -- Collect tempo marks per RawMeasure (`<direction>` with `<sound tempo>` / `<metronome>`, and `<sound>` as a direct measure child) at the cursor onset, from every part (each with its own divisions), merged per measure index. Export `TempoPoint = {beat, bpm}` and `tempoMap(root): Result<TempoPoint[], AppError>` over the unrolled order with the matrix rules. `parseScore` sets `meta.tempoBpm` from the map's first point.
- [x] `src/core/timing/index.ts` -- Add `tempoAt(tempos, beat)` (bpm in force, last point with beat ≤ b), `nextTempoPoint(tempos, afterBeat)`, and `spanSeconds(tempos, fromBeat, toBeat, pct)` (time across points). `wrapAnchor` takes the bpm at A.
- [x] `src/app/transport/transport.ts` -- `LoadedSong.bpm` → `tempos: TempoPoint[]`. Anchors start with `tempoAt(start)`. In `tick`, limit each pass to the next point after `max(seg.beat0, countInEnd)` and before the end; on reaching it push an anchor `{t0: beatToTime(seg, p.beat), beat0: p.beat, bpm: p.bpm, pct: seg.pct}`. Note durations use `spanSeconds`.
- [x] `src/app/transport/index.ts` -- `loadSong` passes `tempoMap(tree)`.
- [x] `src/test-fixtures/musicxml/tempo-change.musicxml` + `golden.ts` -- New golden: 4/4 with a forward/backward repeat, a sound+metronome mark at beat 0, a metronome-only half-note mark mid-bar, a sound-only mark, and a dotted-quarter metronome after the repeat. Add optional `tempos: [beat, bpm][]` to `Golden`.
- [x] `src/core/musicxml/parse.test.ts` -- Assert every golden's map (fixtures without marks → one point at their tempo) and the matrix rows (inline XML for no marks, late mark, units, invalid marks, duplicates, offset).
- [x] `src/core/timing/timing.test.ts` -- `tempoAt`, `nextTempoPoint`, `spanSeconds`, `wrapAnchor` with a map.
- [x] `src/app/transport/transport.test.ts` -- With the tempo-change fixture: note times follow the map at 50/100/150%; note spanning a point; count-in tempo; loop wrap tempo; `beatAt().msPerBeat` before and after a point; a tempo % change after a point keeps the map's bpm.

**Acceptance Criteria:**
- Given the tempo-change golden loaded in Nghe at 100%, when it plays to the end, then every note starts at the time the map gives, within one tick, and the cursor stays on the sounding note.
- Given Theo nhịp on the same song, when frames arrive after a tempo point, then `beatAt` reports that point's msPerBeat, so on-time windows and held lengths use the new tempo.
- Given any existing fixture or starter song, when loaded, then playback times are identical to before this story.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | verification-gap | Seek while a multi-tempo song plays (moveTo live branch) untested | low | Pre-verified: only pre-play seeks in the story-21 block. | patch |
| 2 | verification-gap | Production `loadSong` → `tempoMap` wiring untested | medium | Pre-verified: all transport/session tests inject their own loadSong; feature tests load single-tempo starters only. | patch |
| 3 | blind | Double-dotted unit uses 1.5² (×2.25) instead of ×1.75 | low | `1.5 ** dots` in metronomeBpm; matrix said ×1.5 per dot. Human amended the matrix 2026-12-05. | patch |
| 4 | blind | Direction `<offset>` moves the point without `sound="yes"` | low | MusicXML: a direction offset is visual unless sound="yes". Code followed the matrix; human amended the matrix 2026-12-05. | patch |
| 5 | blind | "metric modulation" test passes without the guard (empty per-minute) | low | `metro(unit('quarter') + unit('eighth'), '')` is rejected by per-minute first. | patch |
| 6 | blind | Tempo % after a point test has a vacuous assertion | low | `expect(tSet).toBeGreaterThan(t0)` is always true. The lookahead edge itself is correct: setTempo re-anchors from the last (point) anchor at scheduledUntil. | patch |
| 7 | blind, edge, verification-gap | `Score.originalTempoBpm` stale vs the map for pre-story scores (metronome-only, out-of-range sound) | low | Nothing reads it at runtime (only written in library-store.ts:82, starters.ts:41); metronome-only now honoured is the story intent. Rare, no user harm. | reject |
| 8 | blind | Ignored out-of-range marks change existing scores silently | low | The matrix specifies ignoring them; out-of-range sound tempos are vanishingly rare. | reject |
| 9 | blind, edge | MusicXML 4 `<beat-unit-tied>` read as the bare unit | low | Real but rare; the fix adds a branch. | reject |
| 10 | blind | AC2 lacks a session-level test | false | AC2 is stated through `beatAt().msPerBeat`, which is tested; scoring reads it per frame, unchanged. | reject |
| 11 | edge | Held length for a note spanning a point uses the pre-point msPerBeat | low | timed.ts:92 takes the first frame's msPerBeat; only the heldMinMs floor shifts, for rare spanning notes. | reject |
| 12 | blind | Score read several times per load | low | Extra pure passes on small trees; no observed cost. | reject |
| 13 | blind | Map invariants unchecked; FALLBACK_BPM duplicates DEFAULT_TEMPO_BPM | low | Only the parser builds maps and they always start at beat 0; the fallback serves only an empty map. | reject |
| 14 | edge | Other parts with extra or mismatched measures lose or misplace marks | low | score-partwise parts share measure structure; malformed files only. | reject |
| 15 | edge | Part order follows part-list, not `<part>` document order | low | Differs only when `<part>` order disagrees with part-list and two parts mark one beat differently. | reject |

## Design Notes

Backfill before the first mark keeps today's behaviour and keeps `Score.originalTempoBpm` equal to the map's first point. A tempo carrying on in play order across a repeat is how a player reads it. Marks come from every part because tempo directions are often written in a part other than part 1. The count-in ignores points before the start beat: its segment already has `tempoAt(start)`.

```
tick: seg = last anchor; next = nextTempoPoint(tempos, max(seg.beat0, countInEnd))
      limit = next && next.beat < endBeat ? next.beat : endBeat
      schedule [scheduledUntil, min(horizonBeat, limit)); if horizonBeat < limit break
      next before end → push anchor at next, continue; else wrap / end as today
```

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm test` -- expected: all pass

## Implementation Notes

- Tempo map built in `core/musicxml/parse.ts` (`tempoMap`, `TempoPoint`, `MIN_MARK_BPM`/`MAX_MARK_BPM` 20–400, applied to `<sound tempo>` as well as `<metronome>`); `core/timing` gained `tempoAt`, `nextTempoPoint`, `spanSeconds`, and an optional map argument on `wrapAnchor`.
- The transport now reads tempo only from the MusicXML; `Score.originalTempoBpm` is still written at import but no longer read at runtime.
- Review fixes: dotted length `2 − 0.5^dots`; a direction `<offset>` counts only with `sound="yes"` (both matrix rows amended by the human); new real-`loadSong` test in `src/app/transport/index.test.ts`.
