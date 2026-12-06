/**
 * The play cursor as a read-only projection of `useTransportStore` (AD-7):
 * a 3px jade (primary) line on the current note and a wash over the current bar
 * (DESIGN.md → play-cursor, sheet-canvas). It subscribes to the store outside
 * React and moves two absolutely placed elements, so playback never
 * re-renders the sheet. While playing it keeps the cursor in the top third of
 * the viewport, jumping per line under `prefers-reduced-motion`.
 */
import { useCallback, useEffect, type RefObject } from 'react';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { NoteKey } from '../../core/schemas';
import { barAtBeat } from '../../core/timing';
import { useTransportStore, type TransportState } from '../transport';

export type SheetCursorRefs = {
  /** The positioned box the overlays live in; the sheet canvas fills it. */
  stage: RefObject<HTMLElement | null>;
  cursor: RefObject<HTMLElement | null>;
  wash: RefObject<HTMLElement | null>;
};

/** Cursor top above this fraction of the viewport height triggers an autoscroll. */
export const TOP_THIRD = 1 / 3;
/** Where an autoscroll puts the cursor's line (fraction of the viewport height). */
export const SCROLL_TARGET = 0.12;

type Box = { left: number; top: number; width: number; height: number };

function place(el: HTMLElement, box: Box | null): void {
  if (!box) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.style.left = `${box.left}px`;
  el.style.top = `${box.top}px`;
  el.style.width = `${box.width}px`;
  el.style.height = `${box.height}px`;
}

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How close (px) the cursor may get to a side of the card before it scrolls sideways. */
export const SIDE_MARGIN_PX = 24;
/** Where a sideways scroll puts the cursor (fraction of the card width from its left). */
export const SIDE_TARGET = 0.25;

/**
 * Story 22: a sheet drawn wider than its card (`.sheet`, `overflow-x: auto`)
 * scrolls sideways while playing so the cursor stays in view.
 */
function followSideways(host: HTMLElement, note: DOMRect): void {
  const card = host.closest<HTMLElement>('.sheet');
  if (!card || card.scrollWidth <= card.clientWidth || typeof card.scrollBy !== 'function') return;
  const view = card.getBoundingClientRect();
  if (note.left >= view.left + SIDE_MARGIN_PX && note.right <= view.right - SIDE_MARGIN_PX) return;
  card.scrollBy({ left: note.left - view.left - view.width * SIDE_TARGET, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
}

/** The measure whose bar is current: from the position on the unrolled timeline. */
function currentMeasure(s: TransportState): number | null {
  if (s.bars.length === 0) return s.currentNoteKey ? Number(s.currentNoteKey.split(':')[0]) : null;
  return s.bars[barAtBeat(s.bars, s.positionBeat)]?.measureIndex ?? null;
}

/**
 * Positions the cursor and bar wash for the current transport state, and
 * returns `keyAtPoint` for tap-to-seek (null for rests and blank space).
 */
export function useSheetCursor(renderer: SheetRenderer | null, drawn: number, refs: SheetCursorRefs): (x: number, y: number) => NoteKey | null {
  const { stage, cursor, wash } = refs;

  useEffect(() => {
    const host = stage.current;
    const line = cursor.current;
    const bar = wash.current;
    if (!host || !line || !bar) return;
    if (!renderer) {
      place(line, null);
      place(bar, null);
      return;
    }
    let lastLineTop: number | null = null;
    let wasPlaying = false;

    const update = (s: TransportState) => {
      const origin = host.getBoundingClientRect();
      const relative = (r: DOMRect): Box => ({ left: r.left - origin.left, top: r.top - origin.top, width: r.width, height: r.height });
      const note = s.currentNoteKey ? renderer.elementFor(s.currentNoteKey) : null;
      const noteMeasure = s.currentNoteKey ? Number(s.currentNoteKey.split(':')[0]) : null;
      const measureEl = noteMeasure !== null ? renderer.measureElementFor(noteMeasure) : null;
      const washMeasure = currentMeasure(s);
      const washEl = washMeasure !== null ? renderer.measureElementFor(washMeasure) : null;

      line.dataset.key = s.currentNoteKey ?? '';
      if (note) {
        const n = note.getBoundingClientRect();
        const m = measureEl?.getBoundingClientRect() ?? n;
        place(line, { left: n.left - origin.left - 4, top: m.top - origin.top, width: 3, height: Math.max(m.height, n.height) });
      } else place(line, null);
      bar.dataset.measure = washMeasure === null ? '' : String(washMeasure);
      place(bar, washEl ? relative(washEl.getBoundingClientRect()) : null);

      // Autoscroll per line while playing: keep the cursor in the top third. A new run re-checks the line.
      if (s.playing && !wasPlaying) lastLineTop = null;
      wasPlaying = s.playing;
      if (!note || !s.playing) return;
      followSideways(host, note.getBoundingClientRect());
      const top = (measureEl ?? note).getBoundingClientRect().top;
      const lineTop = Math.round(top - origin.top);
      if (lineTop === lastLineTop) return;
      lastLineTop = lineTop;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (top >= 0 && top <= vh * TOP_THIRD) return;
      window.scrollBy({ top: top - vh * SCROLL_TARGET, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    };

    update(useTransportStore.getState());
    const off = useTransportStore.subscribe((s, prev) => {
      if (s.currentNoteKey !== prev.currentNoteKey || s.positionBeat !== prev.positionBeat || s.bars !== prev.bars || s.playing !== prev.playing) {
        update(s);
      }
    });
    // OSMD redraws on resize (autoResize); re-measure after it settles.
    let frame = 0;
    let late: ReturnType<typeof setTimeout> | null = null;
    const remeasure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => update(useTransportStore.getState()));
      if (late) clearTimeout(late);
      late = setTimeout(() => update(useTransportStore.getState()), 400);
    };
    window.addEventListener('resize', remeasure);
    return () => {
      off();
      window.removeEventListener('resize', remeasure);
      cancelAnimationFrame(frame);
      if (late) clearTimeout(late);
    };
  }, [renderer, drawn, stage, cursor, wash]);

  return useCallback((x: number, y: number) => renderer?.noteAtPoint(x, y) ?? null, [renderer]);
}
