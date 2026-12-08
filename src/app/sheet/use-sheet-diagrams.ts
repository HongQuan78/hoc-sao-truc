/**
 * Where the drawn fingering diagrams go (DESIGN.md → fingering-diagram,
 * inline placement): one per note the chart has, centred on the diagram slot
 * the render copy reserved under the note label (a placeholder lyric OSMD
 * spaced like any label; the renderer hides its text). The diagrams
 * themselves are drawn by the feature (`ui/FingeringDiagram`, sheet variant)
 * in a layer of the sheet stage, from the placements this hook returns.
 *
 * Like the other overlays it re-measures after every drawing (`drawn`: zoom,
 * labels, theme) and after a resize settles (OSMD's autoResize redraw).
 */
import { useEffect, useState, type RefObject } from 'react';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { HoleState } from '../../core/schemas';
import type { SheetLabels } from './render-copy';

/** One diagram on the stage: the note's passless key, its holes and where its top-left corner goes (stage px). */
export type DiagramPlacement = { key: string; holes: readonly HoleState[]; label: string; left: number; top: number };

export type SheetDiagrams = {
  placements: readonly DiagramPlacement[];
  /** Px per staff space of the drawing (10 at zoom 1); the diagrams and flags are sized from it. */
  space: number;
};

/** The diagram body in staff spaces (DESIGN.md: 5.4 × 1.55sp). */
export const DIAGRAM_SP = { width: 5.4, height: 1.55 } as const;

const EMPTY: SheetDiagrams = { placements: [], space: 10 };

const samePlacements = (a: SheetDiagrams, b: SheetDiagrams) =>
  a.space === b.space &&
  a.placements.length === b.placements.length &&
  a.placements.every((p, i) => {
    const q = b.placements[i];
    return p.key === q.key && p.left === q.left && p.top === q.top && p.holes === q.holes && p.label === q.label;
  });

const round = (v: number) => Math.round(v * 10) / 10;

/** Measures every diagram slot of the drawing and returns where the diagrams go. */
export function useSheetDiagrams(renderer: SheetRenderer | null, drawn: number, labels: SheetLabels | null, refs: { stage: RefObject<HTMLElement | null> }): SheetDiagrams {
  const { stage } = refs;
  const [state, setState] = useState<SheetDiagrams>(EMPTY);

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    const measure = () => {
      if (!renderer) {
        setState((prev) => (prev.placements.length === 0 && prev.space === EMPTY.space ? prev : EMPTY));
        return;
      }
      // The staff space is reported even with diagrams off: the loop flags and the wash follow it.
      const space = renderer.staffSpace() || 10;
      const line = labels?.diagramLine ?? null;
      const origin = host.getBoundingClientRect();
      const placements: DiagramPlacement[] = [];
      for (const [key, diagram] of line === null ? [] : (labels?.diagrams ?? [])) {
        const slot = renderer.labelsFor(`${key}:0`)[line!];
        if (!slot) continue;
        // The slot's placeholder text is hidden by the renderer's engraving pass.
        const r = slot.getBoundingClientRect();
        const cx = (r.left + r.right) / 2 - origin.left;
        const cy = (r.top + r.bottom) / 2 - origin.top;
        placements.push({
          key,
          holes: diagram.holes,
          label: diagram.label,
          left: round(cx - (DIAGRAM_SP.width * space) / 2),
          top: round(cy - (DIAGRAM_SP.height * space) / 2),
        });
      }
      const next = { placements, space: Math.round(space * 100) / 100 };
      setState((prev) => (samePlacements(prev, next) ? prev : next));
    };
    measure();
    let frame = 0;
    let late: ReturnType<typeof setTimeout> | null = null;
    const remeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
      if (late) clearTimeout(late);
      late = setTimeout(measure, 400);
    };
    window.addEventListener('resize', remeasure);
    return () => {
      window.removeEventListener('resize', remeasure);
      cancelAnimationFrame(frame);
      if (late) clearTimeout(late);
    };
  }, [renderer, drawn, labels, stage]);

  return renderer ? state : EMPTY;
}
