/**
 * The A–B loop drawn on the sheet (CAP-7; EXPERIENCE.md → sheet canvas;
 * DESIGN.md → loop-region): a `loop-region` tint over the looped bars, one
 * rect per system line, jade edges at the loop's start and end, and two
 * flag handles on top of those edges (A at the first bar's left edge, B at
 * the last bar's right edge) that move
 * the loop by dragging or with ← / → when focused. A read-only projection of
 * `useTransportStore.loop` (AD-7) plus a local preview while a drag is in
 * progress; changes go out through `onLoop` (wired to `transport.setLoop`).
 * Like the cursor, it subscribes to the store outside React and re-measures
 * after every drawing (`drawn`) and resize.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { TimelineBar } from '../../core/musicxml';
import { normaliseLoop, type BarLoop } from '../../core/timing';
import { useTransportStore, type TransportState } from '../transport';
import { DRAG_THRESHOLD_PX } from './use-sheet-gestures';

/** How far (px) a dragged handle's point is moved into the bar it is anchored to, off the bar edge. */
export const HANDLE_INWARD_PX = 4;

/**
 * DESIGN.md → loop-region, in staff spaces: the region starts 1.6sp above
 * the staff and ends a little under the lowest label row (the diagram row when
 * it is on); 0.16sp edges; 1.7 × 1.6sp flags.
 */
export const LOOP_SP = { above: 1.6, below: 0.4, edge: 0.16, flagWidth: 1.7, flagHeight: 1.6 } as const;

export type LoopEnd = 'a' | 'b';

export type SheetLoopRefs = {
  /** The positioned box the overlays live in. */
  stage: RefObject<HTMLElement | null>;
  /** An absolutely placed, pointer-transparent layer the band rects go in. */
  band: RefObject<HTMLElement | null>;
  handleA: RefObject<HTMLElement | null>;
  handleB: RefObject<HTMLElement | null>;
};

type Rect = { left: number; top: number; right: number; bottom: number };
export type LoopBox = { left: number; top: number; width: number; height: number };

/**
 * One box per system line: the union of the given bar rects whose vertical
 * spans overlap (bars of one line), in line order.
 */
export function loopBoxes(rects: readonly Rect[]): LoopBox[] {
  const lines: Rect[] = [];
  for (const r of [...rects].sort((p, q) => p.top - q.top)) {
    const line = lines.find((l) => r.top < l.bottom && r.bottom > l.top);
    if (line) {
      line.left = Math.min(line.left, r.left);
      line.right = Math.max(line.right, r.right);
      line.top = Math.min(line.top, r.top);
      line.bottom = Math.max(line.bottom, r.bottom);
    } else lines.push({ ...r });
  }
  return lines.map((l) => ({ left: l.left, top: l.top, width: l.right - l.left, height: l.bottom - l.top }));
}

/**
 * The timeline bar a handle dropped on source measure `measureIndex` lands on,
 * staying on the loop's side of the other end where it can: B takes the first
 * play of the measure at or after A (else the last before it), A the last at
 * or before B (else the first after it). Null when the measure never plays.
 */
export function handleTarget(bars: readonly Pick<TimelineBar, 'measureIndex'>[], other: number, which: LoopEnd, measureIndex: number): number | null {
  const plays = bars.flatMap((b, i) => (b.measureIndex === measureIndex ? [i] : []));
  if (plays.length === 0) return null;
  if (which === 'b') return plays.find((i) => i >= other) ?? plays.at(-1)!;
  return plays.findLast((i) => i <= other) ?? plays[0];
}

/** The loop with one end moved to timeline bar `target` (normalised: an end past the other swaps the roles). */
export function loopWithEnd(loop: BarLoop, which: LoopEnd, target: number): BarLoop {
  return normaliseLoop(which === 'a' ? loop.endMeasure : loop.startMeasure, target);
}

/** ← / → on a handle: that end moves one timeline bar, kept on the timeline. */
export function movedLoop(loop: BarLoop, which: LoopEnd, delta: number, barCount: number): BarLoop {
  const end = which === 'a' ? loop.startMeasure : loop.endMeasure;
  const target = Math.min(Math.max(end + delta, 0), Math.max(barCount - 1, 0));
  return loopWithEnd(loop, which, target);
}

/** Pointer and key handlers for one handle button. */
export type LoopHandleProps = {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: PointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: PointerEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
};

export type SheetLoop = {
  /** Shows a loop a drag in progress would set (null: back to the store's loop). */
  preview: (loop: BarLoop | null) => void;
  handleProps: (which: LoopEnd) => LoopHandleProps;
};

function place(el: HTMLElement, box: LoopBox | null): void {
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

/** Moves a handle's anchor point (CSS centres the handle on it), or hides it. */
function placeAt(el: HTMLElement, point: { left: number; top: number } | null): void {
  el.hidden = !point;
  if (!point) return;
  el.style.left = `${point.left}px`;
  el.style.top = `${point.top}px`;
}

/** Draws the loop band and handles, and moves the loop from them. */
export function useSheetLoop(renderer: SheetRenderer | null, drawn: number, refs: SheetLoopRefs, onLoop: (loop: BarLoop) => void): SheetLoop {
  const { stage, band, handleA, handleB } = refs;
  const previewed = useRef<BarLoop | null>(null);
  const redraw = useRef<() => void>(() => {});
  const commit = useRef(onLoop);
  const rendererRef = useRef(renderer);
  useLayoutEffect(() => {
    commit.current = onLoop;
    rendererRef.current = renderer;
  });

  useEffect(() => {
    const host = stage.current;
    const layer = band.current;
    const a = handleA.current;
    const b = handleB.current;
    if (!host || !layer || !a || !b) return;

    const update = (s: TransportState) => {
      const loop = previewed.current ?? s.loop;
      const bars = loop && renderer ? s.bars.slice(loop.startMeasure, loop.endMeasure + 1) : [];
      const origin = host.getBoundingClientRect();
      const sp = renderer?.staffSpace() || 10;
      /** A bar's part of the region: 1.6sp above its staff down through its label and diagram rows. */
      const rectOf = (measureIndex: number | undefined): Rect | null => {
        if (measureIndex === undefined || !renderer) return null;
        const band = renderer.staffBandFor(measureIndex);
        const r = band
          ? { left: band.left, right: band.right, top: band.top - LOOP_SP.above * sp, bottom: band.labelsBottom + LOOP_SP.below * sp }
          : renderer.measureElementFor(measureIndex)?.getBoundingClientRect();
        return r ? { left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top } : null;
      };
      const rects = [...new Set(bars.map((bar) => bar.measureIndex))].map(rectOf).filter((r): r is Rect => r !== null);
      const boxes = loopBoxes(rects);
      const first = loop ? rectOf(s.bars[loop.startMeasure]?.measureIndex) : null;
      const last = loop ? rectOf(s.bars[loop.endMeasure]?.measureIndex) : null;
      /** The jade edge line on a loop end, as tall as that end's region. */
      const edge = (which: LoopEnd, x: number, end: Rect) => {
        const box = boxes.find((bx) => end.top < bx.top + bx.height && end.bottom > bx.top) ?? { top: end.top, height: end.bottom - end.top };
        const el = document.createElement('div');
        el.className = `sheet__loop-edge sheet__loop-edge--${which}`;
        place(el, { left: x - (LOOP_SP.edge * sp) / 2, top: box.top, width: LOOP_SP.edge * sp, height: box.height });
        return el;
      };
      layer.replaceChildren(
        ...boxes.map((box) => {
          const el = document.createElement('div');
          el.className = 'sheet__loop-rect';
          el.dataset.testid = 'sheet-loop';
          place(el, box);
          return el;
        }),
        ...(first ? [edge('a', first.left, first)] : []),
        ...(last ? [edge('b', last.right, last)] : []),
      );
      layer.dataset.loop = loop ? `${loop.startMeasure}-${loop.endMeasure}` : '';
      // The flags (A / B handles) sit on top of each edge: A reaching right, B reaching left. CSS centres
      // the handle on its anchor, the flag's centre; the button around it keeps the touch minimum.
      const half = { x: LOOP_SP.flagWidth / 2 - LOOP_SP.edge / 2, y: LOOP_SP.flagHeight / 2 };
      placeAt(a, first ? { left: first.left + half.x * sp, top: first.top - half.y * sp } : null);
      placeAt(b, last ? { left: last.right - half.x * sp, top: last.top - half.y * sp } : null);
      a.dataset.bar = loop ? String(loop.startMeasure) : '';
      b.dataset.bar = loop ? String(loop.endMeasure) : '';
    };

    redraw.current = () => update(useTransportStore.getState());
    update(useTransportStore.getState());
    const off = useTransportStore.subscribe((s, prev) => {
      if (s.loop !== prev.loop || s.bars !== prev.bars) update(s);
    });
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
      redraw.current = () => {};
      window.removeEventListener('resize', remeasure);
      cancelAnimationFrame(frame);
      if (late) clearTimeout(late);
      layer.replaceChildren();
    };
  }, [renderer, drawn, stage, band, handleA, handleB]);

  const preview = useCallback((loop: BarLoop | null) => {
    previewed.current = loop;
    redraw.current();
  }, []);

  /** The handle being dragged and the loop it would set. */
  const dragging = useRef<{ which: LoopEnd; id: number; start: { x: number; y: number }; offset: { x: number; y: number }; moved: boolean; loop: BarLoop | null } | null>(null);

  const handleProps = useCallback(
    (which: LoopEnd): LoopHandleProps => {
      /**
       * The loop with this end dropped where the pointer is. The handle is centred on its bar's edge, so the
       * pointer is shifted by its press offset from that anchor and a little inward, into the anchored bar.
       */
      const targetAt = (x: number, y: number): BarLoop | null => {
        const { loop, bars } = useTransportStore.getState();
        const r = rendererRef.current;
        const d = dragging.current;
        if (!loop || !r || !d) return null;
        const inward = which === 'a' ? HANDLE_INWARD_PX : -HANDLE_INWARD_PX;
        const measure = r.measureAtPoint(x + d.offset.x + inward, y + d.offset.y + HANDLE_INWARD_PX);
        if (measure === null) return null;
        const other = which === 'a' ? loop.endMeasure : loop.startMeasure;
        const target = handleTarget(bars, other, which, measure);
        return target === null ? null : loopWithEnd(loop, which, target);
      };
      const end = () => {
        dragging.current = null;
        preview(null);
      };
      return {
        onPointerDown: (e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          e.preventDefault();
          // The handle's centre is the anchor: its bar's edge, at the bar's top.
          const box = e.currentTarget.getBoundingClientRect();
          const offset = { x: box.left + box.width / 2 - e.clientX, y: box.top + box.height / 2 - e.clientY };
          dragging.current = { which, id: e.pointerId, start: { x: e.clientX, y: e.clientY }, offset, moved: false, loop: null };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Without capture the drag still ends on pointerup over the handle.
          }
        },
        onPointerMove: (e) => {
          const d = dragging.current;
          if (!d || d.id !== e.pointerId) return;
          if (!d.moved && Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) <= DRAG_THRESHOLD_PX) return;
          d.moved = true;
          const loop = targetAt(e.clientX, e.clientY);
          if (!loop) return;
          d.loop = loop;
          preview(loop);
        },
        onPointerUp: (e) => {
          const d = dragging.current;
          if (!d || d.id !== e.pointerId) return;
          // A press without a drag (a tap, or a focus click) changes nothing.
          const moved = d.moved || Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) > DRAG_THRESHOLD_PX;
          const loop = moved ? (targetAt(e.clientX, e.clientY) ?? d.loop) : null;
          end();
          const current = useTransportStore.getState().loop;
          if (loop && (!current || loop.startMeasure !== current.startMeasure || loop.endMeasure !== current.endMeasure)) commit.current(loop);
        },
        onPointerCancel: (e) => {
          if (dragging.current?.id === e.pointerId) end();
        },
        onKeyDown: (e) => {
          const delta = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          if (delta === 0 || e.altKey || e.ctrlKey || e.metaKey) return;
          const { loop, bars } = useTransportStore.getState();
          // Handled here: the transport's ← / → shortcut (step a note) must not also run.
          e.preventDefault();
          e.stopPropagation();
          if (!loop) return;
          const next = movedLoop(loop, which, delta, bars.length);
          if (next.startMeasure !== loop.startMeasure || next.endMeasure !== loop.endMeasure) commit.current(next);
        },
      };
    },
    [preview],
  );

  return { preview, handleProps };
}
