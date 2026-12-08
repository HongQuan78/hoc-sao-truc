---
title: 'Sheet engraving to MuseScore grade'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: 'def09b2da47c37cb27ece348d903952234d2f22a'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-2-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/DESIGN.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-song-practice.html'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-song-wait-results.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The song sheet uses OSMD's defaults. Its line weights are off, eighths have single flags instead of beams, and fingering shows as a "●●○○○○" text line. The cursor and loop span the whole bar box, including the label rows. Feedback marks show a glyph with no word. This does not meet the DESIGN.md "Sheet engraving standard" (D:581-625, D:834-859).

**Approach:** Bring the Song sheet to the standard: staff/stem/barline weights and colours, beams, a bar number and tempo mark on each system, one note-label row, a drawn 3+3 bamboo diagram 1.4sp under each label, a jade cursor bar and 2.3sp wash confined to the staff band, a loop region with A/B flags, and feedback marks with shape, colour and a caption word. Spike result (2026-12-08): OSMD 2.3.1 cannot select a SMuFL font, and it hard-codes barline widths. Everything else is reachable with OSMD for layout plus an app-owned SVG/overlay decoration layer.

## Boundaries & Constraints

**Always:**
- 1sp = 10px at zoom 1. Use DESIGN.md tokens only, no raw hex. Both themes work through the existing `-dark` twins.
- When a mock disagrees with DESIGN.md, DESIGN.md wins:
  - no title block on the paper (the sub-header is the title block);
  - bar numbers in `staff-meta`;
  - the current label in `primary-strong` 600;
  - scored labels in the `*-text` tones at 600;
  - the caption under the label on every scored note, including "Đúng";
  - marks 3.2sp above the top line;
  - flags on top of each loop edge.
- Transport stays the only clock. The cursor is a read-only projection. NoteKey mapping stays `keyAt`/`elementFor`. Labels and diagrams go only into the render copy and the overlay.
- Feedback is shape + colour + word, through `ui/feedback-style.ts`; `wrong` and `missed` share a style. A bar more than 40% wrong shows one "Thử chậm hơn?" chip and no field of marks.
- The fingering chart stays the placeholder content file. Half-holed = left half filled.
- Every string goes through `t()` in `vi.json` and `en.json`.
- Zoom, drag-to-loop, handle drag/keys, tap-to-seek, WhyHint on tap, auto-scroll and the story-22 label-fit loop keep working.
- `npm run check` passes.

**Never:**
- No change to the sub-header, dock, panel or Results layout (stories 29–30).
- No other staff (MiniStaff, LessonStaff, card/import previews) in this story.
- No scoring, transport or route changes.
- No phone redesign below 1024px.
- No new Dexie data.
- No SMuFL font and no glyph-path substitution.

**Decisions (human delegated, "do your best", 2026-12-08):**
- **Engine:** option A, OSMD 2.3.1 for layout plus an app-owned SVG/overlay decoration layer.
  - The clef, accidental, time-digit and notehead glyphs stay Gonville. This is an accepted deviation from D:726, to be revisited at the done checkpoint (options: Leland glyph swap, custom engraver, Verovio spike).
  - Pin the OSMD version.
- **First-system indent:** dropped. Every system starts at the same x.
- **Scope:** the full spec, feedback marks included. It is not split.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Note with chart entry | Trống cơm, Rê tông | Name label + drawn diagram centred under the note | N/A |
| Note outside chart | Out-of-range pitch | Label "—", no diagram, no gap collapse | N/A |
| Current note | Playing / stepping | Cursor bar 1.1sp above to 1.2sp below the staff, wash behind the note, label `primary-strong` 600, diagram outline and covered holes `primary` | N/A |
| Loop set | A–B over a system break | One region per system, from 1.6sp above the staff through the diagram row; A flag on the first edge, B on the last | N/A |
| Note scored | correct / offpitch / wrong / missed / octave | Mark per D:854-859, notehead base colour, label `*-text` 600, caption word ("Đúng", "Phô +22c", "Sai · Mi", "Quãng tám") | N/A |
| Red-sea bar | More than 40% of a bar's notes wrong | One "Thử chậm hơn?" chip on the bar, no per-note marks in that bar | N/A |
| Zoom / resize / theme switch | OSMD redraw | Decorations rebuilt on the new SVG; no stale nodes | N/A |
| Notes off chart, labels off | Name style off | Diagram row stays, label row collapses | N/A |

</frozen-after-approval>

## Code Map

**Renderer (the only OSMD importer, lazy chunk)**
- `src/adapters/score/osmd-renderer.ts`
  - Options L242-252 (title drawing is already off; `defaultFontFamily` is Be Vietnam Pro).
  - `draw()` L331-342: colours plus the 3 lyric rules. Add the engraving rules here: `StaffLineWidth`, `StaffLineColor`, `StemWidth`, `LedgerLineWidth`, `AutoBeamNotes`, `RenderMeasureNumbersOnlyAtSystemStart`, `MinimumDistanceBetweenSystems`, the lyric height/offset for a 3.6sp label baseline plus the diagram slot.
  - `fittedRender` L272-295 finds lyric text by `textContent`.
  - `ensureIndex` L309 rebuilds after autoResize.
- Barlines are VexFlow `fillRect`s (1px/3px) that config cannot reach. Rewrite their widths in a post-render pass inside the adapter.

**Render copy**
- `src/app/sheet/render-copy.ts`
  - `labelLines` L30 emits name, `holeGlyphs` (L23) and fingering name as lyric lines.
  - Replace the glyph line with a fixed-width placeholder lyric. OSMD then reserves the diagram slot, and the overlay draws the diagram at its box and hides the text.
  - `src/core/musicxml/render-copy.ts` `addLyrics` L113 stays.

**Overlays**
- `src/app/sheet/`:
  - `use-sheet-cursor.ts` L97-103: the cursor and wash use the measure rect today. Switch both to the staff-line band.
  - `use-sheet-loop.ts`: `loopBoxes` L39, handles L156-157.
  - `use-sheet-feedback.ts` L108-133: classes, badges, chips. `styleOf` is injected because `app` can't import `ui`.
  - `use-sheet.ts` L49-59: token colours re-read on theme change.
- `src/features/song/SheetCanvas.tsx`: layer order and test ids `sheet-stage/wash/loop-band/canvas/badges/cursor/handle-a/handle-b/chip`.
- `src/ui/FingeringDiagram.tsx` already draws a 3+3 SVG (sizes 10/14/20). Reuse its geometry for a sheet size matching D:846-850 (5.4 × 1.55sp body, 0.32sp holes, node divider).
- `src/ui/feedback-style.ts` `FEEDBACK_STYLE` L18-31: glyph, word key, tone.
- `src/ui/base.css`: `.sheet*` L2530-2681, `.fingering*` L977-1015.
- Tokens are in `src/ui/tokens.css`, generated by `npm run tokens`; check that the `staff-*`, `fingering-*`, `loop-region`, `cursor-wash` and `feedback-*-text` tokens exist.

**Tests that pin today's behaviour (update them)**
- `src/app/sheet/sheet.test.ts` L19-52 (●○ lines).
- `src/features/song/song.test.tsx` L96 (lyric line 2 regex).
- `src/adapters/score/osmd-renderer.test.ts` (lyric injection, rules set before load).
- `src/app/sheet/{cursor,feedback,loop}.test.tsx`.
- e2e:
  - `wait-mode.spec.ts` L45-60 (`toHaveText('↑8')`);
  - `sheet-phone.spec.ts` L67-80 (●○ text);
  - `playback.spec.ts` (`#osmd-m{m}-0`, `.vf-stavenote`, handle aria).

**Fixture:** `src/content/songs/trong-com.json`, route `#/song/starter:trong-com`.

## Tasks & Acceptance

**Execution:**
- [x] `src/adapters/score/osmd-renderer.ts` -- Set the engraving rules from tokens (sp-based, scaled by zoom). Turn `AutoBeamNotes` on. Add a post-render pass that sets barline widths (0.16sp thin; a thin + thick final) and exposes per-system staff-band geometry (top/bottom line y, x-range) and each label/diagram-slot box via the `SheetRenderer` API. Re-run on every redraw.
- [x] `src/app/sheet/render-copy.ts` -- Lines become: name, then a diagram placeholder (fixed width), then the fingering name only if today's behaviour shows it. Expose the hole states per NoteKey for the overlay.
- [x] `src/ui/FingeringDiagram.tsx` -- Add the sheet variant: pill body, node divider, 0.32sp holes, half = left half filled, and a `current` state (`primary` outline 1.9px and covered holes).
- [x] `src/app/sheet/use-sheet-diagrams.ts` (new) plus a layer in `SheetCanvas.tsx` -- Draw one diagram per note at its slot, hide the placeholder text, and rebuild on `drawn`.
- [x] `src/app/sheet/use-sheet-cursor.ts` -- Cursor bar 0.22sp with rounded ends, spanning the staff band −1.1sp/+1.2sp. Wash 2.3sp wide behind the current note. Mark the current label/diagram.
- [x] `src/app/sheet/use-sheet-loop.ts` -- Region from 1.6sp above the staff through the diagram row, 0.5sp corners, 0.16sp edges, 1.7 × 1.6sp A/B flags on top of the edges. Keep the handle test ids, aria and drag/keys.
- [x] `src/app/sheet/use-sheet-feedback.ts` plus `src/ui/feedback-style.ts` -- Shaped marks (circle/diamond/rounded square/octave pill) 3.2sp above the top line, the notehead coloured with the base colour, the label in the `*-text` tone at 600, and a caption word under the label. Apply the red-sea rule.
- [x] `src/ui/base.css` and `src/ui/tokens.css` (via DESIGN.md/`npm run tokens` only if a token is missing) -- Sheet paper (padding 6px 22px 96px, radius 14px, outline-variant border), the overlay styles, and dark-theme twins.
- [x] `src/content/i18n/vi.json`, `en.json` -- Caption words, the red-sea chip, and the diagram aria. Delete the unused `song.sheet.hole.*` keys.
- [x] Tests:
  - update the pinned tests listed in the Code Map;
  - add tests for the barline pass, the diagram layer (count, half-hole, current), the cursor band never below the staff + 1.2sp, loop flags, caption words, and the red-sea chip;
  - update the e2e assertions that rely on ●○ text or the bare "↑8".

**Acceptance Criteria:**
- Given Trống cơm at 1440×900 and zoom 1, when the sheet renders, then staff lines are 1.1px `staff-line`, stems 1.3px, thin barlines 1.6px, eighths beamed, a bar number starts each system after the first, and no ●○◐ text exists in the DOM.
- Given playback, when the cursor moves, then its bottom edge never passes the staff bottom + 1.2sp, and the label row is never covered.
- Given dark theme, when the sheet renders, then every sheet colour comes from a `-dark` twin.
- Given `npm run check`, then everything passes.

## Implementation Notes

- Implemented by a subagent from this spec.
  - `npm run check` was green after implementation (90 files, 1304 tests; initial JS 157.3 KB gzip).
  - The e2e tests `playback`, `wait-mode`, `sheet-phone` and `success-signal` pass.
- New renderer API:
  - `staffSpace`, `staffBandFor`, `headFor`, `labelsFor`;
  - `engraveSheet` post-pass;
  - `ENGRAVING_RULES`.
- The diagram slot is `DIAGRAM_SLOT_TEXT` (six underscores, a hidden lyric). `sheetCopy` returns `{xml, labels}`. `useSheetDiagrams` and the `FingeringDiagram` `sheet` variant are new.
- Surprise: on phones the sheet was drawn before Be Vietnam Pro loaded, so the fallback face measured the slot narrow and diagrams overlapped. `draw()` now waits for both label weights (capped at 2s).
- The red-sea chips are sheet-only (DESIGN.md >40% rule), on top of the scoring's own chips (≥2 misses, ≥50%). Scoring is unchanged.
- The half-hole fills the left half in every `FingeringDiagram` variant.
- Review patches applied: 12 items. Added the `feedback-octave-text` token to DESIGN.md (regenerated). REPEAT_END barlines keep VexFlow spacing (re-spacing collided with the dots). The chip lowers the tempo in any mode. After review: `npm run check` green (1310 tests), e2e 9/9.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Evidence | Route |
|---|-------|---------|---------|----------|-------|
| 1 | edge | Current label loses to the feedback tone when the current note is scored | medium | `base.css` L2622 `.sheet-label--current` precedes the tone rules at L2716-2727 with equal specificity; in Chờ the live attempt is on the current note | patch |
| 2 | blind | No `feedback-octave-text` token; octave labels and captions use the base colour | medium | `tokens.css` L49/L233 has only `feedback-octave` and `-container` | patch |
| 3 | blind, edge, verif | Red-sea counts the live (unfinished) attempt, so the chip appears mid-bar | medium | `redSeaBars` uses `marksOf(p)`, which adds `p.live` | patch |
| 4 | blind, edge, verif | Red-sea fires on one slip in 1–2 note bars | low | Literal frozen intent ("more than 40% of a bar's notes wrong"); Trống cơm bars 2/4 have 2/1 notes. Raised to the human at the done checkpoint | reject |
| 5 | edge | Red-sea bars keep coloured noteheads under the chip | low | The tone class is applied before the red-sea `continue`; matrix says no per-note marks | patch |
| 6 | blind | After the chip is dismissed the bar stays blank for the run | low | Red-sea `continue` still applies to dismissed bars | patch |
| 7 | edge | Red-sea chips appear in Tempo mode and call `waitPractice.slowerFromChip` | medium | `timed-session.ts` L110 publishes results; the SheetCanvas chip always calls waitPractice | patch |
| 8 | edge | Cursor falls back to the measure box and covers labels when the band is null | low | `use-sheet-cursor.ts` fallback `Math.max(m.bottom, n.bottom)`; direct correction | patch |
| 9 | edge | `--sheet-sp` stops following zoom with diagrams off | low | `useSheetDiagrams` returns `EMPTY` (space 10) when `diagramLine` is null; direct correction | patch |
| 10 | blind | The diagram slot is hidden in two places | low | Both `engraveSheet` and `useSheetDiagrams` set visibility; deletion | patch |
| 11 | blind | Diagram SVGs flood screen readers | medium | `sheet__diagrams` is not `aria-hidden`; each diagram is `role=img` | patch |
| 12 | blind, edge | REPEAT_END matched as a final bar; thin line moves toward the repeat dots | maybe-false | VexFlow REPEAT_END draws thin+thick (1/3px) like END; needs a render of Bèo dạt mây trôi | patch (verify by render) |
| 13 | verif | `staffBandFor` geometry never checked on a real drawing | medium | The only real test checks non-null and a trivially true `>=` | patch (test) |
| 14 | verif | Bar-number y only tested on a synthetic SVG | medium | `osmd-renderer.test.ts` L317-335 encodes the assumed sibling order | patch (test) |
| 15 | verif | Red-sea chip dismissal untested in SheetCanvas | medium | Only the hook's `dismissChip` is called directly | patch (test) |
| 16 | verif, blind | Current-diagram highlight untested in the layer | medium | Feature tests mock `labelsFor: () => []` | patch (test) |
| 17 | blind, edge | Captions can collide on dense bars | maybe-false | No collision handling for captions; starter eighths leave about 75px at zoom 1. Would be medium on 16th-note imports | defer |
| 18 | blind, edge | Live wrong caption reads "Sai" until recorded ("Sai · Mi") | low | `WaitLive` evaluation has no midi; the fix needs scoring plumbing | reject |
| 19 | edge | Synthetic red-sea chip key hard-coded to pass 0 | low | The local dismiss is keyed by measureIndex; the session ignores unknown bars | reject |
| 20 | blind, edge | No tempo mark on each system | false | DESIGN.md D:842 puts the tempo mark above the first system only; the Approach sentence means bar numbers per system | reject |
| 21 | blind | Region and caption heights vary per bar | low | `loopBoxes` unions each line's rects, so the region is uniform per system | reject |
| 22 | blind | Rules assigned before and after `load` | low | Redundant but harmless; no named harm | reject |
| 23 | blind | Cursor bar sits at the wash's left edge | maybe-false | Matches the spike rendering of the mock; DESIGN.md does not fix the x within the wash. Would be low | reject |
| 24 | blind | Dark-theme CSS colours untested | low | Token twins are generated; jsdom can't compute them | reject |
| 25 | blind | Labels stale after a failed re-render | low | Needs a render failure after a naming change; the error state hides the stage | reject |
| 26 | edge | 10-hole chart drops holes 7–10 in the sheet variant | low | Only 6-hole charts ship; 10-hole diagrams are out of scope (epic) | reject |
| 27 | edge | Barline rect without width becomes NaN | false | VexFlow always writes `width` on barline `fillRect`s; the real-drawing test rewrites every rect | reject |
| 28 | edge | Rect-only barlines never paired as a final bar | false | The real-drawing test confirms the final bar pairs (thin + thick) | reject |
| 29 | edge | Empty `noteKeys` makes every bar red-sea | false | Both sessions publish `noteKeys` with the run (`wait-session.ts` L95, `timed-session.ts` L110) | reject |
| 30 | blind | Spec "Tests" task unticked; sprint at in-progress | low | Bookkeeping: the checkbox didn't match the tick pass; sprint status follows the workflow | reject |

## Design Notes

- **Why the placeholder lyric:** OSMD's spacing already avoids collisions between lyric boxes (the story-22 fit loop). Reserving the diagram slot as a lyric keeps that spacing honest, so the diagram row never overlaps neighbours without a second layout engine.
- **Overlays stay HTML/SVG outside OSMD's SVG** where they are today (cursor, loop, badges). The diagrams sit in the same positioned stage, so zoom and resize use the existing `drawn` signal.

## Verification

**Commands:**
- `npm run check` -- expected: all green.
- `npx playwright test e2e/playback.spec.ts e2e/wait-mode.spec.ts e2e/sheet-phone.spec.ts` -- expected: pass.

**Manual checks:**
- `npm run dev` at 1440×900, `#/song/starter:trong-com`: screenshot in light and dark. The human compares it with MuseScore side by side (done checkpoint).
