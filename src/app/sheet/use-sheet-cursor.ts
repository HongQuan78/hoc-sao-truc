/**
 * The play cursor as a read-only projection of `useTransportStore` (AD-7;
 * DESIGN.md → play-cursor): a 0.22sp jade (primary) bar with rounded ends at
 * the current note, reaching 1.1sp above and 1.2sp below the staff and never
 * into the label row, and a 2.3sp `cursor-wash` column behind the note. The
 * current note's label turns `primary-strong` at weight 600. It subscribes to
 * the store outside React and moves absolutely placed elements, so playback
 * never re-renders the sheet. While playing it keeps the cursor in the top
 * third of the viewport, jumping per line under `prefers-reduced-motion`.
 */
import { useCallback, useEffect, useRef, type RefObject } from 'react';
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

export type SheetCursorOptions = {
  /** The label line holding the note name (null when names are off): it is marked on the current note. */
  nameLine?: number | null;
};

/** Cursor top above this fraction of the viewport height triggers an autoscroll. */
export const TOP_THIRD = 1 / 3;
/** Where an autoscroll puts the cursor's line (fraction of the viewport height). */
export const SCROLL_TARGET = 0.12;

/** DESIGN.md → play-cursor, in staff spaces. */
export const CURSOR_SP = { width: 0.22, above: 1.1, below: 1.2, wash: 2.3 } as const;
/** The class the current note's label gets (CSS: `primary-strong`, 600). */
export const CURRENT_LABEL_CLASS = 'sheet-label--current';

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

/**
 * The nearest ancestor that scrolls vertically (the Song stage, story 29,
 * where the document itself never scrolls); null when the page scrolls.
 */
function scrollParent(host: HTMLElement): HTMLElement | null {
  for (let el = host.parentElement; el && el !== document.body; el = el.parentElement) {
    const y = getComputedStyle(el).overflowY;
    if ((y === 'auto' || y === 'scroll') && el.scrollHeight > el.clientHeight && typeof el.scrollBy === 'function') return el;
  }
  return null;
}

/** The measure whose bar is current: from the position on the unrolled timeline. */
function currentMeasure(s: TransportState): number | null {
  if (s.bars.length === 0) return s.currentNoteKey ? Number(s.currentNoteKey.split(':')[0]) : null;
  return s.bars[barAtBeat(s.bars, s.positionBeat)]?.measureIndex ?? null;
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * Positions the cursor and note wash for the current transport state, and
 * returns `keyAtPoint` for tap-to-seek (null for rests and blank space).
 */
export function useSheetCursor(
  renderer: SheetRenderer | null,
  drawn: number,
  refs: SheetCursorRefs,
  options: SheetCursorOptions = {},
): (x: number, y: number) => NoteKey | null {
  const { stage, cursor, wash } = refs;
  const nameLine = useRef(options.nameLine ?? null);
  nameLine.current = options.nameLine ?? null;

  useEffect(() => {
    const host = stage.current;
    const line = cursor.current;
    const column = wash.current;
    if (!host || !line || !column) return;
    if (!renderer) {
      place(line, null);
      place(column, null);
      return;
    }
    let lastLineTop: number | null = null;
    let wasPlaying = false;
    let marked: Element | null = null;

    const mark = (key: NoteKey | null) => {
      const index = nameLine.current;
      const label = key && index !== null ? (renderer.labelsFor(key)[index] ?? null) : null;
      if (label === marked) return;
      marked?.classList.remove(CURRENT_LABEL_CLASS);
      label?.classList.add(CURRENT_LABEL_CLASS);
      marked = label;
    };

    const update = (s: TransportState) => {
      const origin = host.getBoundingClientRect();
      const note = s.currentNoteKey ? renderer.elementFor(s.currentNoteKey) : null;
      const head = s.currentNoteKey ? (renderer.headFor(s.currentNoteKey) ?? note) : null;
      const noteMeasure = s.currentNoteKey ? Number(s.currentNoteKey.split(':')[0]) : null;
      const band = noteMeasure !== null ? renderer.staffBandFor(noteMeasure) : null;
      const measureEl = !band && noteMeasure !== null ? renderer.measureElementFor(noteMeasure) : null;
      const sp = renderer.staffSpace() || 10;

      line.dataset.key = s.currentNoteKey ?? '';
      column.dataset.measure = String(currentMeasure(s) ?? '');
      if (note && head) {
        const n = head.getBoundingClientRect();
        // The staff band (lines only), or the bar's box when the renderer can't tell.
        const m = band ?? measureEl?.getBoundingClientRect() ?? n;
        const top = band ? band.top - CURSOR_SP.above * sp : Math.min(m.top, n.top);
        // Without a band the bar's box reaches down over the labels: stop just under the notehead instead.
        const bottom = (band ? band.bottom : n.bottom) + CURSOR_SP.below * sp;
        const washLeft = (n.left + n.right) / 2 - (CURSOR_SP.wash * sp) / 2 - origin.left;
        const box = { top: round(top - origin.top), height: round(bottom - top) };
        place(line, { ...box, left: round(washLeft), width: round(CURSOR_SP.width * sp) });
        place(column, { ...box, left: round(washLeft), width: round(CURSOR_SP.wash * sp) });
      } else {
        place(line, null);
        place(column, null);
      }
      mark(note ? s.currentNoteKey : null);

      // Autoscroll per line while playing: keep the cursor in the top third. A new run re-checks the line.
      if (s.playing && !wasPlaying) lastLineTop = null;
      wasPlaying = s.playing;
      if (!note || !s.playing) return;
      followSideways(host, note.getBoundingClientRect());
      const top = band ? band.top - CURSOR_SP.above * sp : (measureEl ?? note).getBoundingClientRect().top;
      const lineTop = Math.round(top - origin.top);
      if (lineTop === lastLineTop) return;
      lastLineTop = lineTop;
      const scroller = scrollParent(host);
      const behavior = prefersReducedMotion() ? 'auto' : 'smooth';
      if (scroller) {
        const view = scroller.getBoundingClientRect();
        const rel = top - view.top;
        if (rel >= 0 && rel <= view.height * TOP_THIRD) return;
        scroller.scrollBy({ top: rel - view.height * SCROLL_TARGET, behavior });
        return;
      }
      const vh = window.innerHeight || document.documentElement.clientHeight;
      if (top >= 0 && top <= vh * TOP_THIRD) return;
      window.scrollBy({ top: top - vh * SCROLL_TARGET, behavior });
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
      marked?.classList.remove(CURRENT_LABEL_CLASS);
    };
  }, [renderer, drawn, stage, cursor, wash]);

  return useCallback((x: number, y: number) => renderer?.noteAtPoint(x, y) ?? null, [renderer]);
}
