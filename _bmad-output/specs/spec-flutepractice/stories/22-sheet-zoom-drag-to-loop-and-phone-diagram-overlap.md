---
title: 'Sheet zoom, drag-to-loop and phone diagram overlap'
type: 'feature'
created: '2026-12-05'
status: 'done'
baseline_commit: 'e5f8fa2c11c80a5b67dd4d67dfd2a69ec1f01c2d'
route: 'dispatch'
review_loop_iteration: 1
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The EXPERIENCE.md sheet canvas row promises pinch / Ctrl+scroll zoom and drag-across-bars A–B loops with draggable handles (CAP-6, CAP-7), deferred since stories 6 and 7. Loops can only be set with the A–B button and `L`, and the loop is not drawn on the sheet. At about 390px wide with the default hole-diagram line on, diagrams overlap in tight bars (four eighth notes).

**Approach:** Zoom re-renders OSMD at a new `Zoom` factor; overlays re-measure after each drawing. A drag across bars sets the loop through the existing `transport.setLoop`; a loop band with two handles is drawn over the looped bars and the handles move A or B. The overlap is fixed in the renderer's engraving at narrow widths.

**Decisions (human, 2026-12-05):**
- Touch drag: on touch, a long-press (≈400 ms, < 8px movement) then drag sets a loop; mouse and pen drags start at once. A touch that moves before the long-press scrolls the page as today. Handles can be dragged on touch directly.
- Zoom is session-only: one zoom level, shared by all songs, kept in memory until reload. No storage.
- Overlap fix: OSMD widens tight bars so lyric lines never overlap (lyric elongation / x-padding rules); a bar wider than the screen makes the sheet scroll sideways (`.sheet` is already `overflow-x: auto`). Diagram glyphs keep their size.
- Overlap fix, amended after review (human, 2026-12-05): OSMD has one page width per song, so when any bar needs widening the whole sheet is drawn wider and scrolls sideways on phones. Accepted. While playing, the sheet also scrolls sideways to keep the cursor in view.

## Boundaries & Constraints

**Always:** Gestures stay in `app/sheet` + `features/song`; OSMD stays only in `adapters/score/osmd-renderer` (AD-5). The loop stays whole-bar `BarLoop` on timeline indexes, mutated only through transport actions (AD-7). Tap-to-seek, the Chờ "Vì sao?" tap, the chips, the A–B button and `L` keep working. Every overlay (cursor, wash, badges, chips, loop band) lines up after a zoom. Handles are at least the touch minimum (`--spacing-touch-min`). Existing unit and e2e tests pass.

**Never:** No change to the Score or ExpectedNote schemas, no Dexie version bump. No browser page zoom interception other than Ctrl+wheel over the sheet. No partial-bar loops. No new zoom buttons in the transport bar.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Ctrl+wheel | Ctrl/⌘ + wheel over the sheet | Zoom steps by 10% within 50–200%, page zoom prevented; one re-render per burst | Wheel without Ctrl scrolls the page as today |
| Pinch | Two pointers on the sheet | Zoom follows the pinch ratio, clamped 50–200%, applied on release (live CSS scale while pinching) | A third pointer or a cancel ends the pinch at the last value |
| Drag across bars | Pointer down on bar m, moved to bar n (≥ 1 bar away or > 8px), released | `setLoop(normaliseLoop(a, b))` on the timeline bars for m and n; no seek | Release on blank space between lines → the nearest bar on that line |
| Short press | Pointer moves < 8px | Tap behaviour unchanged (seek / "Vì sao?") | N/A |
| Repeated measure | m or n is inside a repeat | A = the timeline bar for m in the pass at the cursor (else its first pass); B = the first timeline bar ≥ A for n | B source before A in play order → A and B swap |
| Handle drag | Drag the A or B handle to bar k | Loop becomes A..k or k..B, normalised | A handle past B swaps the roles |
| No loop / loopA pending | `loop` null | No band, no handles | N/A |
| Zoom while playing | Playback running | Playback continues, cursor re-placed after the re-render, autoscroll keeps working | N/A |
| Phone diagrams | 390px viewport, defaults (diagram on), bar of four eighths | No two lyric lines of one note row overlap; diagrams stay legible | N/A |

</frozen-after-approval>

## Code Map

- `src/adapters/score/osmd-renderer.ts` -- `createSheetRenderer` options; add `setZoom(f)` (sets `osmd.Zoom`, re-renders, queued like `render`), `measureAtPoint(x, y)` (source measure index under/nearest a point, from part-1 `measureElementFor` rects), and the engraving rules for the overlap fix (set before `load`, lyrics are measured then). Reuse `distanceTo`, the render `queue`.
- `src/app/sheet/use-sheet.ts` -- `useSheetView`: `drawn` bump after every drawing; add a zoom effect so a zoom bumps `drawn` (cursor, feedback and the new loop band re-measure on it).
- `src/app/sheet/use-sheet-cursor.ts` -- pattern to copy for the loop band: subscribe to `useTransportStore` outside React, `place()` absolutely in the stage, re-measure on resize. Wash uses `measureElementFor` of timeline bars' `measureIndex`.
- New `src/app/sheet/use-sheet-gestures.ts` -- pointer handling (tap vs drag threshold, pinch, Ctrl+wheel) and the timeline-bar resolution rule from the matrix; pure helpers (`timelineBarFor(bars, measureIndex, positionBeat)`, `nextZoom`) exported for unit tests.
- New `src/app/sheet/use-sheet-loop.ts` -- loop band + A/B handle placement from `s.loop` and `s.bars` (one rect per system line the loop spans).
- `src/app/sheet/index.ts` -- export the new hooks/helpers.
- `src/features/song/SheetCanvas.tsx` -- `onClick` tap becomes the gestures hook's tap callback; add band and handle elements (handles are focusable buttons with aria labels, ←/→ moves them one bar).
- `src/app/transport/transport.ts` -- `setLoop`, `normaliseLoop`, `loopRange`, `barAtBeat`; no change expected. `TransportState.bars` (`TimelineBar.measureIndex`, `passIndex`).
- `src/ui/base.css` -- `.sheet__stage` `touch-action: pan-x pan-y` (one-finger scroll stays native, pinch reaches our handlers), new `.sheet__loop`, `.sheet__handle` using bamboo tokens; `.sheet` already `overflow-x: auto`.
- `src/content/i18n/{vi,en}.json` -- handle aria labels ("Điểm A, ô nhịp {bar}").
- Do not change: `core/timing` loop maths, `useSheetFeedback` (re-measures on `drawn`), the A–B button and shortcuts.

## Tasks & Acceptance

**Execution:**
- [x] `src/adapters/score/osmd-renderer.ts` + test -- `setZoom`, `measureAtPoint`, overlap engraving rules.
- [x] `src/app/sheet/use-sheet.ts` -- zoom state (clamped 0.5–2), re-render, `drawn` bump.
- [x] `src/app/sheet/use-sheet-gestures.ts` + test -- tap/drag/pinch/Ctrl+wheel; matrix rows for drag, repeat, short press, wheel.
- [x] `src/app/sheet/use-sheet-loop.ts` + test -- band and handles; handle drag and keyboard move.
- [x] `src/features/song/SheetCanvas.tsx`, `src/ui/base.css`, i18n -- wire the elements.
- [x] `e2e/playback.spec.ts` -- drag across two bars sets the loop (A–B button shows the range) and a wrap plays; Ctrl+wheel zooms (sheet svg width changes, cursor still on a note).
- [x] `src/app/sheet/use-sheet-cursor.ts` + test -- while playing, scroll the `.sheet` card horizontally so the cursor stays in view when the sheet is wider than the card (reduced motion: jump).
- [x] `e2e/` new 390px check -- default settings, starter with tight bars: no two lyric boxes of one line intersect.

**Acceptance Criteria:**
- Given a loop set by dragging, when Play is pressed, then playback wraps at that loop exactly as one set with the A–B button.
- Given any zoom level, when a note is tapped, then the cursor moves to that note.
- Given a loop, when the A–B button or `L` clears it, then the band and handles disappear.

## Design Notes

Drag vs tap: pointerdown records the start; the gesture becomes a loop drag only once it crosses 8px or another bar, so a tap still fires the existing seek / hint path on pointerup. Touch long-press: once it fires, a non-passive `touchmove` listener on the stage calls `preventDefault` until release so the page does not scroll under the drag; a `pointercancel` before it (the browser started scrolling) aborts it. Overlap rules: if OSMD's elongation cap still lets lyrics collide, the renderer may give OSMD a page width larger than the container for that drawing, never smaller. Zoom re-renders are debounced (~150 ms) because an OSMD render of a long song takes tens of ms.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npm test` -- expected: all pass
- `npx playwright test e2e/playback.spec.ts` and the new 390px spec -- expected: pass

## Implementation Notes

- Overlap fix: the engraving rules alone (`LYRIC_SPACING_RULES`: elongation cap 12, label gap 0.6, no overflow into the next bar) were not enough. At 390px OSMD squeezes a bar that is wider than the page, and it measures the ●○◐ glyphs narrower than the browser draws them. So every drawing goes through `fittedRender` in the renderer, which wraps `osmd.render` and so also covers autoResize and zoom. It measures the drawn lyric boxes and, if neighbours on one line touch, redraws on a wider page (`container.style.width`, never narrower, at most 4× the container, up to 4 passes). The sheet card then scrolls sideways. The page width is global in OSMD, so every system gets wider, not just the tight bar.
- OSMD `load` resets `Zoom`: the renderer keeps the factor and applies it again before every drawing.
- Zoom is a session-only zustand store (`useSheetZoomStore`, app/sheet). `useSheetView` redraws 150 ms after the last change and bumps `drawn`.
- Drag-to-loop and handle drags call `transport.setLoop` through callbacks passed in by `SheetCanvas`. app/sheet does not import the transport singleton.
- A touch long-press released without moving is still a tap (matrix "Short press").
- e2e: OSMD keeps the SVG width at the page width, so the zoom check asserts that the SVG height and the bar size grow, not the SVG width.

## Spec Change Log

- Review pass 1 (triage #1, #2, intent_gap): the overlap fit widens the whole page, not only the tight bar, and the cursor did not follow sideways. The human accepted whole-sheet sideways scroll on phones (frozen Decisions amended) and asked for horizontal cursor-follow (new task). Known-bad state avoided: on a phone the cursor plays off the right edge of a wider sheet. KEEP: zoom, drag-to-loop, handles and the `fittedRender` fit are unchanged; no code reverted because the existing fit already matches the amended decision.

## Review Triage Log

| # | Source | Finding | Verdict | Evidence | Route |
|---|--------|---------|---------|----------|-------|
| 1 | blind | Overlap fit widens the whole page, not the tight bar: every system on a phone scrolls sideways | medium | `fittedRender` sets `container.style.width`; OSMD page width is global (Trống cơm 326→490px). The human chose sideways scroll "in rare bars". | intent_gap |
| 2 | blind | No horizontal cursor follow once the sheet is wider than the screen | medium | `use-sheet-cursor` only calls `window.scrollBy` vertically; `.sheet` scrolls on x. Follows from #1. | intent_gap (with #1) |
| 3 | edge | Tapping/pressing a handle without moving commits a loop one bar longer/shorter | medium | Handles are centred on the bar edge (`translate(-50%)`); `onPointerUp` resolves `measureAtPoint` under the pointer, which is the neighbouring bar on half the button. | patch |
| 4 | verification-gap | Handle drag and ←/→ not verified in the real SheetCanvas | medium | Pre-verified: loop.test uses its own harness; e2e never moves a handle. | patch |
| 5 | blind, edge, verification-gap | Pinch CSS scale sticks; failed zoom never retried | low | `canvas.style.transform` cleared only on `drawn`; zoom effect early-returns when store returns to `appliedZoom`; `appliedZoom` set before the result; renderer keeps new `zoomFactor` on throw. | patch |
| 6 | edge, verification-gap | Stale pointer id makes a later mouse press a pinch | low | Pointer added on pointerdown; with `press.measure` null no capture, a release outside the stage leaves it in `pointers`. | patch |
| 7 | blind | Ctrl+wheel e2e page-zoom assertion cannot fail | low | Synthetic wheel never changes `devicePixelRatio`. | patch |
| 8 | blind | Phone e2e writes a screenshot every run | low | `page.screenshot(... test-results/sheet-390-*.png)` leftover debug. | patch |
| 9 | blind | Touch long-press gives no feedback when armed | low | Nothing changes when the 400 ms timer arms; the band appears only after a move. | patch |
| 10 | blind | fittedRender redraws 2–5× per drawing on phones, recomputing the width each time | medium | Resets `style.width` then re-fits on every render, zoom and autoResize. | defer |
| 11 | blind | Touch, pinch and handle-drag paths have no real-browser/device test | medium | Unit tests fake PointerEvents with MouseEvents; e2e covers mouse only. | defer |
| 12 | verification-gap | Handle aria-label bar number after a repeat untested | low | Pre-verified gap; only loop 0–1 on a repeat-free song is asserted. | reject |
| 13 | blind | Overlays misaligned during pinch and the debounce | low | Transient by design (matrix: live CSS scale while pinching); lines up after the redraw. | reject |
| 14 | blind | Lyric boxes matched by text could catch other SVG text | low | Other text (measure numbers) sits on a different row, and rows are compared separately. | reject |
| 15 | blind | Zoom has no anchor, reset or keyboard path | low | Intent defines pinch and Ctrl+wheel only; browser Ctrl+± still works; anchoring adds scroll maths. | reject |
| 16 | blind | measureAtPoint reads every bar rect per move | low | Reads with no layout invalidation between them are cheap; no observed jank. | reject |
| 17 | blind | Handles can cover notes or be clipped at the stage edge | low | 6px clip of a 44px button past 16px padding; notes under the top corner are rare. | reject |
| 18 | blind | Handle a11y: focus lost on clear, no hint, no announcement | low | Real but minor; the A–B button text already announces the range. | reject |
| 19 | blind | Phone e2e skips scrollWidth and vertical name/diagram collisions | low | Rows are offset vertically by OSMD; the scroll assertion depends on #1. | reject |
| 20 | blind | Fit gives up silently at 4 passes / 4× | low | Rare (200% zoom on 390px); no user-facing error to show. | reject |
| 21 | edge | Mouse drag with `press.measure` null then a click seeks | false | `measure` is null only without a drawing; `keyAtPoint` is then null too, so no seek. | reject |
| 22 | edge | Loop band over non-contiguous measures covers a skipped volta bar | low | Real on loops spanning a first ending; rare; fix needs run splitting. | reject |
| 23 | edge | Centres ≤ 1px apart waste fit passes | low | Labels of one row are never that close in practice. | reject |
| 24 | edge | A press crossing a barline under 8px becomes a loop | low | Matches the matrix ("≥ 1 bar away or > 8px"); taps land on notes, not barlines. | reject |
| 25 | edge | Mobile may suppress click after a long-press, so no tap | maybe-false | Needs a real Android/iOS check; low if true (long-press is not the normal tap). | reject |
| 26 | edge | autoResize fit redraw does not bump `drawn` | low | Overlays re-measure on resize (rAF + 400 ms). | reject |
