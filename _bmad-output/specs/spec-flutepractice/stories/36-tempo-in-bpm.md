---
title: 'Tempo in BPM'
type: 'feature'
created: '2026-12-16'
status: 'done'
baseline_commit: '61c902fffe58d8a01e5dc704e883c669ed5fa71e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The song's speed control shows and steps a percentage ("100%", "Chậm hơn 5%"), so learners can't set or read a real tempo. The learner wants to set the tempo itself (CAP-7, SPEC decisions of 2026-12-16).

**Approach:** Keep the transport's internal tempo ratio (`tempoPct`), but make every learner-facing tempo a BPM: the dock shows "♩ N" from the song's own tempo (first tempo mark, else 100 BPM), −/+ and `[` `]` step 5 BPM, a "Gốc ♩ N" control resets to the song's tempo, and Results show BPM only.

## Boundaries & Constraints

**Always:**
- Base BPM is the song's first tempo point (`Score.originalTempoBpm` == `tempos[0].bpm`; parser default 100).
- Allowed range: 25–150% of base, expressed as BPM rounded inward to multiples of 5; exactly the base (100%) is always allowed even when not a multiple of 5.
- −/+ moves to the next multiple of 5 BPM below/above the current BPM (96 → 95 / 100), clamped to range; long-press repeat and keyboard activation keep working.
- "Thử chậm hơn?" keeps lowering by 20 points of ratio, then snaps to the 5 BPM grid.
- Remembered tempo, PracticeSession `tempoPct` and scoring (`onTimeMs(tempoPct)`) stay a ratio; old stored 5%-grid values load unchanged (no schema/Dexie change).
- Songs with tempo changes: the ratio scales every later mark as today.
- Vietnamese and English copy both updated; no "%" shown for tempo anywhere in the song screen.

**Never:**
- No storage migration, no new persisted fields.
- Don't implement the drill-loop 70% drop or the "Chậm rãi" preference (not built today; out of scope).
- Don't change percentages that are scores (% correct, % on time).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Default | base 96, no remembered tempo | dock "♩ 96", "Gốc ♩ 96" | N/A |
| Step up / down | base 96 at 100%, press + / − | ♩ 100 / ♩ 95 | N/A |
| Range | base 96 | min ♩ 25 (ceil5 of 24), max ♩ 140 (floor5 of 144); button at the bound is disabled | N/A |
| Reset | ♩ 70 on base 96, tap "Gốc ♩ 96" | ♩ 96 (pct 100), saved | N/A |
| Chip | base 96 at 100%, "Thử chậm hơn?" | 80% → ♩ 76.8 → ♩ 75 | N/A |
| Legacy pref | stored tempoPct 70 on base 96 | loads, shows ♩ 65 (67.2 snapped) | invalid/NaN → 100% as today |
| No mark | file without tempo | base 100: ♩ 100, steps 105/95 | N/A |
| Tiny base | base 12 (range 3–18 has multiples 5,10,15) | steps among 5/10/15 plus 12 | if no multiple of 5 fits, only base is allowed |

</frozen-after-approval>

## Code Map

- `src/core/timing/index.ts` -- `clampTempo` (snaps to 5% grid, 25–150), `TEMPO_*` constants. Add pure BPM helpers here.
- `src/app/transport/transport.ts` -- `setTempo` (L554, clamps then re-anchors), `nudgeTempo` (L717, ±5%), load (L678, clamps remembered value); `song.tempos[0].bpm` is the base. Interface at L129.
- `src/app/practice/wait-practice.ts` -- `CHIP_TEMPO_STEP = 20`, chip calls `transport.setTempo(pct − 20)` (L144).
- `src/app/stores/library-store.ts:141` -- `saveTempo` clamps with `clampTempo` before persisting.
- `src/features/song/TransportBar.tsx` -- dock tempo group L285–295 (`transport-tempo` output shows `{pct}%`, `.dock__bpm` shows BPM; disable at `TEMPO_MIN/MAX_PCT`); `bpm` prop = `score.originalTempoBpm` from `SongScreen.tsx:142`.
- `src/features/song/ResultsSheet.tsx:108–125` -- `ResultsTags` uses `song.results.tempoPct` / `tempoTag` (shows %).
- `src/content/i18n/vi.json` / `en.json` -- `song.transport.tempoValue|slower|faster` (L830–832), `song.chip.slowerAria` (L869), `song.results.tempoTag|tempoPct` (L896–897).
- Tests: `src/core/timing/timing.test.ts:41–45`, `src/app/transport/transport.test.ts:210–295, 775`, `src/features/song/transport-bar.test.tsx` (labels "Chậm hơn 5%", text "100%"/"110%"), `src/features/song/tempo-mode.test.tsx`, `e2e/playback.spec.ts:39`, `e2e/tempo-mode.spec.ts:99–101`.
- Don't touch: `core/scoring/*`, `core/schemas/*`, `adapters/storage/*`, `PracticeHistory.tsx` (shows score %, not tempo).

## Tasks & Acceptance

**Execution:**
- [x] `src/core/timing/index.ts` -- `clampTempo` clamps 25–150 without the 5% snap; add `TEMPO_STEP_BPM = 5`, `tempoBpm(base, pct)`, `tempoRangePct(base)`, `snapTempoPct(base, pct)`, `nudgeTempoPct(base, pct, dir)` per Boundaries -- one pure source of BPM rules.
- [x] `src/app/transport/transport.ts` -- `setTempo` snaps via `snapTempoPct` with the loaded song's base (plain `clampTempo` when no song); `nudgeTempo` uses `nudgeTempoPct`; add `resetTempo()` = 100%; load snaps the remembered value -- transport owns tempo state.
- [x] `src/app/practice/wait-practice.ts` -- keep −20 points; snapping now happens in `setTempo` (comment update only if needed).
- [x] `src/features/song/TransportBar.tsx` -- output shows "♩ N"; replace `.dock__bpm` with a "Gốc ♩ N" button calling `resetTempo` (disabled at 100%); disable −/+ at `tempoRangePct` bounds; slower/faster labels in BPM -- the learner-visible change.
- [x] `src/features/song/ResultsSheet.tsx` -- tempo tag shows "♩ N" only; hide the tag when `bpm` is undefined -- no % for tempo.
- [x] `src/content/i18n/vi.json`, `en.json` -- `tempoValue` "♩ {bpm}", slower "Chậm hơn 5 BPM"/"5 BPM slower", faster likewise, new `song.transport.original` "Gốc ♩ {bpm}" + `originalAria` "Về nhịp độ gốc ♩ {bpm}"/"Back to the original tempo ♩ {bpm}", `results.tempoTag` "♩ {bpm}", drop `results.tempoPct`, chip aria without "20%".
- [x] Tests -- unit-test the matrix in `timing.test.ts`; update `transport.test.ts`, `transport-bar.test.tsx`, `tempo-mode.test.tsx`, `e2e/playback.spec.ts`, `e2e/tempo-mode.spec.ts` to BPM expectations; add reset and bound-disable tests.

**Acceptance Criteria:**
- Given a song open in any mode, when the learner looks at the dock, then the tempo reads "♩ N" and no tempo "%" appears anywhere on the song screen or in Results.
- Given a changed tempo, when the learner leaves and reopens the song, then the same BPM shows.
- Given a run is playing, when the tempo changes or resets, then the cursor stays continuous (re-anchor as today).

## Implementation Notes

- BPM rules live in `core/timing` (`snapTempoPct`, `nudgeTempoPct`, `tempoRangePct`, `tempoBpm`); `clampTempo` no longer snaps to 5%. Transport snaps against `song.tempos[0].bpm` and adds `resetTempo()`.
- "Gốc ♩ N" uses `aria-disabled` at the base (not `disabled`) so keyboard focus and the toolbar's roving tab stop stay put; 24px minimum target. English label "Original ♩ {bpm}".
- Stored ratios are now fractional (e.g. 72.9167); the schema already accepts positive floats. Unit tests on 120 BPM songs moved to on-grid ratios.
- Verified: `npm run check` (97 files, 1456 tests, build, bundle) and the two e2e specs (4/4) pass after review patches.

## Spec Change Log

## Review Triage Log

| # | Source | Finding | Verdict | Evidence / route |
|---|--------|---------|---------|------------------|
| 1 | blind, edge, verif | Gốc disables itself on reset; keyboard focus drops to body | medium | `disabled={… \|\| atBase}` flips true in the click handler; Toolbar ITEMS skips `button[disabled]`. patch: aria-disabled. |
| 2 | edge | Gốc toggling disabled shifts Toolbar roving index (tab stop lands on Gốc after +) | medium | Same root as 1: Toolbar.sync keeps `current` index while the item list grows by one before +. patch with 1. |
| 3 | blind | Disabled look relies on `.dock button:disabled` specificity | low | Same root as 1; explicit aria-disabled rule needed once 1 is fixed. patch with 1. |
| 4 | blind | Gốc tap target below 24px (WCAG 2.2 AA target size) | medium | `.dock .dock__original` padding 0 4px, no min-height; SPEC requires WCAG 2.2 AA. patch: min-height target-min. |
| 5 | blind, edge | Two base-BPM sources (originalTempoBpm vs tempos[0].bpm) can disagree | false | Score.originalTempoBpm = parse meta.tempoBpm = tempos[0].bpm (parse.ts:568) of the same stored musicXml the transport re-parses; MIDI stored as MusicXML too. |
| 6 | blind | Base < 5 BPM makes "slower" speed up | false | Parser accepts marks only 20–400 BPM (parse.ts MIN_MARK_BPM); default 100. Unreachable. |
| 7 | edge | Chip does not slow on base < 12.5 BPM | false | Unreachable for the same reason; at base 20, 80% → 16 → ♩ 15 slows. |
| 8 | blind | Dock shows first mark × ratio while a later tempo section plays | false | Decided in Boundaries ("ratio scales every later mark as today") and SPEC assumption; intended. |
| 9 | blind | Lần luyện history shows no tempo at all | low | Pre-existing: PracticeHistory never showed tempo; nothing shows % there. defer. |
| 10 | blind | ♩ glyph may be read oddly by screen readers, no "BPM" spoken | low | Real but minor (SRs read "quarter note 96"); fix adds hidden text in several places. rejected. |
| 11 | blind | Chip aria label no longer names an amount | low | Copy choice; the dock live region announces the new tempo after the tap. rejected. |
| 12 | blind | Spec "load unchanged" vs snapping on load; snapped value not saved until next change | low | Stored row untouched (no migration) as intended; played value snaps; harmless. rejected. |
| 13 | blind | Stored ratios are long decimals | low | Schema accepts positive floats; reload snaps back to the same BPM (tested). rejected. |
| 14 | blind | English strings untested | low | vi is default and tested; en keys mirror vi. rejected. |
| 15 | blind | Story file records empty, Code Map line refs stale | false | Implementation Notes/triage are filled by step 4–5; line refs were accurate at planning. |

## Design Notes

Snapping in BPM space: `bpm = base*pct/100`; snap to `round(bpm/5)*5`, clamp to `[ceil5(base*0.25), floor5(base*1.5)]`, return `bpm*100/base`; `pct === 100` passes through. Nudge: up → `floor5(bpm+ε)+5`, down → `ceil5(bpm−ε)−5`, then clamp. If the clamp range is empty, only 100% is valid.

## Verification

**Commands:**
- `npm run check` -- expected: typecheck, lint, vitest, build and bundle check pass.
- `npx playwright test e2e/playback.spec.ts e2e/tempo-mode.spec.ts` -- expected: pass.
