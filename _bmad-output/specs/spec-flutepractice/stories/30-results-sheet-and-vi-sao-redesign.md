---
title: 'Results sheet and "Vì sao?" redesign'
type: 'feature'
created: '2026-12-15'
status: 'done'
baseline_commit: 'e44cedeb45ff07267046222516496596a3833ab6'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/EXPERIENCE.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-song-wait-results.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Results is still the pre-redesign 720px sheet: one stacked column with a ring, a metric list, bars as text rows, and no history. "Vì sao?" is a centred dialog that floats away from the note it explains. Neither matches Direction C (CAP-10, CAP-11).

**Approach:** Restyle Results as the three-column bottom sheet from M:172-191/288-310:
- Summary: segmented score ring, verdict, three stat rows, "Học thêm".
- Hardest bars: a thumbnail card per bar, each with "Luyện lại ô nhịp {n}".
- This song's history.

Restyle "Vì sao?" as a popover anchored to the tapped note: a header strip, side-by-side fingerings, one tip and "Học thêm".

Scoring, metrics, session saving and the drill loop stay unchanged. Only presentation changes.

**Decisions (human, 2026-12-15):**
- **Results width:** a 1080px bottom sheet with three columns, as in the story text and the mock. This overrides D:676/873.
- **Drill:** "Luyện lại ô nhịp n" keeps its loop-only behaviour. No 70% tempo drop.
- **Live listening card** (the heard note in the Chờ callout): deferred to deferred-work.md and not built here.
- **Spec length:** kept as one spec (about 2,100 tokens).
- **"Vì sao?" fingering size:** the 356px width wins. Both diagrams stay side by side, scaled to about 10px holes as in the mock, instead of D:852's 20px.

## Boundaries & Constraints

**Always:**
- DESIGN.md tokens only, with no raw hex; both themes go through the `-dark` twins.
- Feedback always shows shape, word and colour together, through `ui/feedback-style.ts`.
- Overlays never stack: the existing `useWhyHint` rule holds.
- Results is a `Dialog` named "Kết quả", focus-trapped, closed by Esc or "Đóng kết quả", and returns focus on close. Esc keeps the note colouring.
- "Vì sao?" is `role=dialog` named "Vì sao?". It closes on Esc, on an outside click, and on "Đóng gợi ý", and returns focus to the trigger.
- 220ms opacity + 8px rise. Under reduced motion, no rise and no ring animation.
- Keep every existing test id: `results-*`, `why-hint-*`, `history-*`, `practice-history`.
- Strings go through `t()` in vi.json and en.json. `npm run check` passes.

**Never:**
- No change to `core/scoring`, metrics, `MOST_MISSED_LIMIT`, Dexie or routes.
- No new transport API.
- No feature-to-feature imports.
- No redesign below 1024px: columns stack in the existing sheet.
- Do not build: a delta chip "+6% so với lần trước", a "Thử chậm hơn?" chip in Results, a bar → "Vì sao?" link from Results, or the dark sign-off (story 35).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Theo nhịp run ends | 1440×900, 18/23 correct, 3 missed bars | Bottom sheet; header "Kết quả" + tags (mode, "90% · ♩ 86", scope "Cả bài · ô 1–8" or A–B); col 1 ring (segments per feedback tone, centre "78%" / "đúng nốt"), verdict "Đúng 18/23 nốt. Ô nhịp 3 khó nhất — luyện riêng nhé?", rows Đúng nốt / Đúng nhịp / Độ lệch TB, legend, Học thêm; col 2 "Các ô nhịp hay sai" cards; col 3 "Lần luyện" with this run marked "Lần này"; footer save note + "Chơi lại cả bài" + primary | Save failure → existing `ErrorNotice` alert in footer |
| Chờ run | mode wait | Đúng nhịp shows "—" + "Chế độ Chờ không chấm nhịp" | N/A |
| Clean run | no missed bars | Col 2 shows `results-clean` "Không có ô nhịp nào sai"; primary becomes "Chơi lại cả bài" | N/A |
| First / best | verdict first / best | "Lần đầu — đây là điểm xuất phát của {address}." / 2px primary ring + "Tốt nhất" badge | N/A |
| Bar card | missed bar n | Thumbnail of bar n's notes (wrong/off-pitch tinted), "Ô nhịp n" (+ "khó nhất" on first), "sai x trên y nốt", up to 2 detail lines ("◇ Fa♯ phô +24c", "✕ thổi Rê thay Mi"), button "Luyện lại ô nhịp n" → `drillBar` | Missing per-note detail → counts line only |
| Late latency | `latencyHint` | Existing hint row + "Hiệu chỉnh độ trễ" kept in col 1 | N/A |
| Tap non-green note | note mark | Popover 356px anchored under the note with an arrow; header strip (`feedback-wrong-container`) "Vì sao? Bạn thổi Mi, bài cần Fa♯."; "Ô 1 · nốt 2"; two fingerings side by side, scaled to fit 356px (about 10px holes, per the human 2026-12-15), "Bạn thổi …" / "Bài cần …", differing holes ringed; tip; Học thêm; "Esc đóng" | Out of range → existing `why-hint-out-of-range`; no tip/link → omitted |
| V key / no anchor | cursor note, element not found | Popover anchored to cursor note, or centred if no element | N/A |

</frozen-after-approval>

## Code Map

- `src/features/song/ResultsSheet.tsx` -- `ResultsSheet()` has no props and reads `usePracticeStore` (`sheetOpen`, `summary: RunSummary`). It has a local `ScoreRing` at L39, the metrics `<dl>`, the latency row, the bar list and `results-replay`. Restructure it into header + three columns + footer and keep every test id.
  - The data shapes are `RunMetrics` and `MissedBar` (`bar`, `measureIndex`, `passIndex`, `measureLabel`, `firstNoteKey`, `misses`, `notes`) in `src/core/scoring/metrics.ts` L19/L67.
  - Actions: `waitPractice.drillBar` / `replayAll` / `closeResults` in `src/app/practice/wait-practice.ts` L147-160; `calibrate()` stays.
- Bar thumbnail: there is no per-measure engraving. Use `MiniStaff` (`src/ui/MiniStaff.tsx`; notes `{midi, name, tone}`), the same staff as card and import previews. Take the bar's notes and per-note results from `app/sheet` (`resultAt`/noteKeys, `NoteResult.targetMidi`/played midi). If a read-only selector is needed, add it in `src/app/`.
- History column: reuse `PracticeHistory({ scoreId })` from `src/features/song/PracticeHistory.tsx`. It is self-contained and has `historyVersion`. Add an optional prop, such as `currentRunId`, to mark "Lần này", and a compact variant class.
- `src/features/song/WhyHint.tsx` -- Today `Dialog` + `NoteBadge` + `.why-hint__compare` (`FingeringDiagram size=20 numbers marked`), tip and learn. It becomes an anchored popover. `useWhyHint` lives in `SongScreen.tsx` L49-65; the anchor comes from the tapped element (`SheetCanvas.tsx` L92) or the cursor note's element (V key, `use-transport-shortcuts.ts` L40).
- `src/ui/` -- Add a `Popover` primitive (anchor rect, placement below/above with an arrow, focus trap, Esc, outside click, focus return) and export it. Extract `ScoreRing` from ResultsSheet only if it stays generic; otherwise keep it local.
- `src/ui/base.css` -- `.dialog--sheet` L1910-1940; `.why-hint*` L1944-1958; `.results*` L1959-2062; `.history*` L3433. Use the feedback tokens (`-container`, `-text`), `--rounded-*`, `--spacing-*`, `colors.scrim` and `surface-raised`. Do not add new hex values.
- Tests pinning markup:
  - `wait-mode.test.tsx` ~L320-400;
  - `tempo-mode.test.tsx` L190-269;
  - `why-hint.test.tsx` and `why-hint-fallback.test.tsx`.
  - e2e: `wait-mode.spec` L127, `tempo-mode.spec` L114 and `success-signal.spec` L77 (dialog "Kết quả", `/^Luyện lại ô nhịp /`).

## Tasks & Acceptance

**Execution:**
- [x] `src/ui/Popover.tsx`, `src/ui/index.ts` -- Anchored popover primitive with tests: placement and flip, Esc, outside click, focus return.
- [x] `src/app/…` -- Read-only bar-notes + results selector for thumbnails and detail lines, if one is missing.
- [x] `src/features/song/ResultsSheet.tsx` (+ small `ResultsBarCard.tsx`) -- The three-column layout per the matrix.
- [x] `src/features/song/PracticeHistory.tsx` -- Optional `currentRunId`/compact props.
- [x] `src/features/song/WhyHint.tsx`, `SongScreen.tsx`, `SheetCanvas.tsx` -- The popover with the anchor passed through `useWhyHint`.
- [x] `src/ui/base.css` -- Sheet (bottom-anchored, top radius, grid 330 | 1fr | 300 with dividers; columns stack below 1024), ring, cards, popover. Remove dead rules.
- [x] `src/content/i18n/vi.json`, `en.json` -- New strings. Delete unused keys.
- [x] Tests -- Update the pinned tests. Add tests for: the Chờ "—" caption, clean run, first/best states, bar card detail lines, the history "Lần này" marker, drill from a card, popover anchoring/fallback, and the outside-click close.

**Acceptance Criteria:**
- Given 1440×900 after a Theo nhịp run, when Results opens, then three columns are visible without inner horizontal scroll and the sheet top leaves the score visible above it.
- Given keyboard only, when Results opens, then focus is inside it, Tab cycles within it, and Esc returns focus to the sheet with the colouring kept.
- Given `npm run check` and `npx playwright test`, then all pass, except the pre-existing `settings.spec.ts:99` failure.

## Implementation Notes

- Implemented by a subagent from this spec.
- New files:
  - `src/ui/Popover.tsx` (pure `placePopover` plus the component);
  - `src/ui/use-modal-focus.ts` (focus, Esc and the Tab trap, moved out of `Dialog`);
  - `src/app/practice/bar-results.ts` (`barResults`, read-only);
  - `src/features/song/ResultsBarCard.tsx`.
- `Dialog` gained optional `meta`, `returnFocus` and `className` props. `MiniStaff` tones now include `offpitch` and `octave`.
- `PracticeHistory` gained `currentRunId`, `variant="compact"` and `testId`. Inside Results it uses the test id `results-history`, so tests don't find two `practice-history` copies.
- Footer primary: with missed bars it reads "Luyện lại ô khó · ô n" (drills the hardest bar); after a clean run it is "Chơi lại cả bài". The cards keep "Luyện lại ô nhịp n", so the e2e `/^Luyện lại ô nhịp /` match stays unique.
- Human decision during the matrix audit (2026-12-15): the "Vì sao?" fingerings are scaled to fit 356px, about 10px holes (see Intent).
- Results closes onto `#main`. The popover's outside-click layer is transparent, so the note it explains stays visible.
- Review patches applied (triage #1–10). At verification `npm run check` passed with 1359 tests, and `npx playwright test` passed 16 of 17. The one failure is the pre-existing `settings.spec.ts:99`.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | edge | After a loop pass, cards and tags read the next pass's rows and snapshot | medium | `wait-session.ts` L124 `newRun` replaces `results`/`noteKeys`/`snapshot`/`runId` before Results opens on stop (L166). `ResultsBarCard` reads the live store | patch (guard by `runId`, counts only) + defer (carry rows into `RunSummary`) |
| 2 | edge | The popover focuses its first control while `visibility: hidden`, so real browsers refuse the focus | medium | `useModalFocus` passive effect runs before the layout-effect `setPos` re-render on a discrete event, while the box is still `visibility: hidden` | patch |
| 3 | blind, edge | The popover overflows the viewport when neither side fits | low | `placePopover` keeps the full height on "below"; `max-height` is the whole viewport. Likely on short windows | patch |
| 4 | blind, edge | The 356px width overflows viewports narrower than 380px | medium | There is no width clamp; phones of 360px are common and must stay usable | patch |
| 5 | blind, edge | Focus is lost after closing a popover opened by a tap | low | The opener is `body` after a pointer tap, so focus goes nowhere. The spec says "returns focus to the trigger" | patch |
| 6 | blind | The primary's accessible name is glued: "Luyện lại ô khó· ô 1" | low | Two keys are joined with no space; `wait-mode.test` L351 pins the glued text | patch |
| 7 | blind | The WhyHint comment says 20px holes | low | It contradicts the human decision. A direct correction | patch |
| 8 | verif, blind | The V-key anchoring to a visible cursor is untested | medium | The only V test asserts `center` | patch (test) |
| 9 | verif | Pass filtering in `barResults`/`useWhere` is untested | medium | Every fixture key is pass 0 | patch (test) |
| 10 | blind | The 1440×900 three-column acceptance criterion has no automated check | medium | Only a throwaway Playwright run checked it | patch (e2e) |
| 11 | edge | An off-screen anchor puts the popover off-screen | low | The full-screen popover layer captures the wheel, so the sheet cannot scroll while it is open, and V uses the auto-scrolled cursor | reject |
| 12 | blind | V anchors to the cursor bar, not the note element | low | The cursor spans the note's staff band at the note's x, so the arrow points at the note column. The fix adds plumbing | reject |
| 13 | blind | noteKey is parsed by hand in two places | low | Both are consistent (strings with strings, numbers with numbers). Refactor only | reject |
| 14 | blind | `scopeText` duplicates `sectionText` | low | Same keys and logic; cosmetic duplication | reject |
| 15 | blind | The thumbnail note count can differ from "trên y nốt" after a partial run | low | Only a discarded or cut-short pass reaches it; Results shows finished passes | reject |
| 16 | blind | `closeOnBackdrop` is now unused by features | low | It stays a tested Dialog option; removing it is API churn | reject |
| 17 | blind | Raw px sizes in CSS | low | The spec forbids raw hex, not px; existing CSS uses px the same way | reject |
| 18 | blind | The tempo tag shows in Chờ | false | Tempo is a property of any run; only on-time scoring is Theo nhịp only | reject |
| 19 | blind | bpm comes from `originalTempoBpm` | low | It matches the mock's "90% · ♩ 86". Tempo-change songs show the opening tempo | reject |
| 20 | blind | The popover position can go stale after a re-engrave | low | The layer blocks zoom and scroll while open | reject |
| 21 | blind | Spec status differs from the sprint status | false | By design: the sprint moves to review at the end of the build | reject |
| 22 | blind | The "Đúng x/y" count can disagree with the % | false | `metrics.ts` L56-60: `pctCorrect` uses the same `right = correct + offpitch` | reject |
| 23 | edge | An off-pitch result with null cents reads "0c" | low | `held.ts` L168 always sets cents for off-pitch; timed scoring only marks off-pitch from a cents value | reject |
| 24 | edge | The dark-theme best-ring glow was removed | low | Best is now the 2px primary ring plus the badge (D:873); the dark sign-off is story 35 | reject |

## Design Notes

Decisions where the mock and the docs differ (the docs win unless the story text is explicit):
- **Ring:** segmented in the feedback colours (D:873), not the mock's single jade arc.
- **Legend:** kept (D:862).
- **Popover header:** the `feedback-wrong-container` strip with "Vì sao? Bạn thổi Mi, bài cần Fa♯." (D:863).
- **Comparison fingerings:** side by side, scaled to fit 356px (human decision, which overrides D:852).
- **History order:** follows `PracticeHistory`'s existing order.
- **Thumbnails:** `MiniStaff` rather than a per-bar OSMD render, because adapters are not reachable from features and no per-measure renderer exists. This is the same compromise the card previews made.

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test` -- expected: pass, except the known `settings.spec.ts:99`.

**Manual checks:**
- `npm run dev` at 1440×900, `#/song/starter:trong-com`:
  - Results after a Chờ run and after a Theo nhịp run;
  - a clean run;
  - "Vì sao?" from a red note near the top and near the bottom of the sheet (the popover flips).
