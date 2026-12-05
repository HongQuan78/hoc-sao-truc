/**
 * Pointer gestures on the sheet (CAP-6, CAP-7; EXPERIENCE.md → sheet canvas):
 *
 * - a tap (moves < 8px) keeps the existing tap behaviour (`onTap`: seek or
 *   the Chờ "Vì sao?" hint);
 * - a drag across bars sets a whole-bar loop (`onLoop`, wired to
 *   `transport.setLoop`), previewed while dragging (`onPreview`). Mouse and pen
 *   drags start at once; a touch drag needs a long-press first (≈400 ms, < 8px),
 *   so a touch that moves earlier still scrolls the page;
 * - two pointers pinch-zoom (live CSS scale, applied on release), and
 *   Ctrl/⌘ + wheel over the sheet steps the zoom by 10%, never the page zoom.
 *
 * Listeners are native (the wheel and touchmove ones must be non-passive);
 * events that start on a button inside the stage (chips, loop handles) are
 * left to that button.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { TimelineBar } from '../../core/musicxml';
import { barAtBeat, normaliseLoop, type BarLoop } from '../../core/timing';
import { useTransportStore } from '../transport';
import { clampZoom, useSheetZoomStore, ZOOM_STEP } from './use-sheet';

/** A pointer that moves less than this stays a tap. */
export const DRAG_THRESHOLD_PX = 8;
/** How long a touch must rest before it can drag a loop. */
export const LONG_PRESS_MS = 400;
/** Wheel delta (px) that makes one zoom step; a mouse notch is ~100, a trackpad pinch sends many small ones. */
export const WHEEL_STEP_DELTA = 50;
/** A pause this long ends a wheel burst (its leftover delta is dropped). */
const WHEEL_IDLE_MS = 200;

export type SheetGestureRefs = {
  /** The positioned box the listeners go on. */
  stage: RefObject<HTMLElement | null>;
  /** The drawing, scaled live while pinching. */
  canvas: RefObject<HTMLElement | null>;
};

export type SheetGestureHandlers = {
  /** A tap at a client point (no drag, no pinch). */
  onTap: (clientX: number, clientY: number) => void;
  /** A finished loop drag. */
  onLoop: (loop: BarLoop) => void;
  /** The loop a drag in progress would set, or null when it ends. */
  onPreview: (loop: BarLoop | null) => void;
};

/** One Ctrl+wheel step from `current`: 10% in or out, on the 10% grid, inside 50–200%. */
export function nextZoom(current: number, direction: 1 | -1): number {
  const steps = Math.round(current / ZOOM_STEP) + direction;
  return clampZoom(steps * ZOOM_STEP);
}

/**
 * The timeline bar of source measure `measureIndex`: the one in the pass the
 * cursor is in (at `positionBeat`), else its first pass; null when the
 * timeline never plays it.
 */
export function timelineBarFor(bars: readonly TimelineBar[], measureIndex: number, positionBeat: number): number | null {
  const pass = bars[barAtBeat(bars, positionBeat)]?.passIndex ?? 0;
  let first: number | null = null;
  for (let i = 0; i < bars.length; i++) {
    if (bars[i].measureIndex !== measureIndex) continue;
    if (bars[i].passIndex === pass) return i;
    first ??= i;
  }
  return first;
}

/**
 * The loop a drag from source measure `from` to `to` sets (matrix, story 22):
 * A is `from`'s timeline bar in the cursor's pass (else its first pass), B the
 * first timeline bar of `to` at or after A; when `to` only plays before A, the
 * two swap. Null when either measure is not on the timeline.
 */
export function loopForDrag(bars: readonly TimelineBar[], from: number, to: number, positionBeat: number): BarLoop | null {
  const a = timelineBarFor(bars, from, positionBeat);
  if (a === null) return null;
  for (let i = a; i < bars.length; i++) if (bars[i].measureIndex === to) return normaliseLoop(a, i);
  const b = timelineBarFor(bars, to, positionBeat);
  return b === null ? null : normaliseLoop(a, b);
}

type Point = { x: number; y: number };

/** Wires the tap, loop drag, pinch and Ctrl+wheel gestures to the stage. */
export function useSheetGestures(renderer: SheetRenderer | null, drawn: number, refs: SheetGestureRefs, handlers: SheetGestureHandlers): void {
  const { stage, canvas } = refs;
  const latest = useRef(handlers);
  // Updated at commit (not in a later passive effect), so an event right after a drawing sees its renderer.
  useLayoutEffect(() => {
    latest.current = handlers;
  });

  // A pinch keeps its live CSS scale until the drawing at the new zoom lands.
  useEffect(() => {
    const el = canvas.current;
    if (el) el.style.transform = '';
  }, [drawn, canvas]);

  useEffect(() => {
    const host = stage.current;
    if (!host) return;
    const pointers = new Map<number, Point & { mouse: boolean }>();
    /** The single-pointer gesture in progress. */
    let press: { id: number; start: Point; touch: boolean; armed: boolean; measure: number | null; dragging: boolean; previewing: boolean; loop: BarLoop | null } | null = null;
    let longPress: ReturnType<typeof setTimeout> | null = null;
    let pinch: { startDistance: number; base: number; zoom: number } | null = null;
    /** Pointers stay ignored until all are up (after a pinch). */
    let settled = false;
    /** The next click is the end of a drag or a pinch, not a tap. */
    let swallowClick = false;
    let wheelDelta = 0;
    let wheelAt = 0;

    const onButton = (target: EventTarget | null) => target instanceof Element && target.closest('button') !== null && host.contains(target.closest('button'));
    const clearLongPress = () => {
      if (longPress) clearTimeout(longPress);
      longPress = null;
    };
    const endPress = () => {
      clearLongPress();
      if (press?.dragging || press?.previewing) latest.current.onPreview(null);
      press = null;
    };
    const setCanvasScale = (scale: number) => {
      const el = canvas.current;
      if (!el) return;
      el.style.transformOrigin = '0 0';
      el.style.transform = scale === 1 ? '' : `scale(${scale})`;
    };
    const endPinch = () => {
      if (!pinch) return;
      const { zoom, base } = pinch;
      pinch = null;
      settled = true;
      swallowClick = true;
      if (zoom === base) setCanvasScale(1);
      else useSheetZoomStore.getState().setZoom(zoom);
    };
    const distance = () => {
      const [p, q] = [...pointers.values()];
      return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
    };
    const dragLoop = (p: Point): BarLoop | null => {
      if (!renderer || press?.measure == null) return null;
      const to = renderer.measureAtPoint(p.x, p.y);
      if (to === null) return null;
      const { bars, positionBeat } = useTransportStore.getState();
      return loopForDrag(bars, press.measure, to, positionBeat);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (onButton(e.target)) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const mouse = e.pointerType === 'mouse';
      // A mouse cannot pinch: a mouse id still listed was released outside the stage.
      if (mouse) {
        for (const [id, p] of pointers) {
          if (!p.mouse) continue;
          pointers.delete(id);
          if (press?.id === id) endPress();
        }
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, mouse });
      if (pointers.size === 1) {
        settled = false;
        swallowClick = false;
      }
      if (settled) return;
      if (pointers.size === 2) {
        endPress();
        pinch = { startDistance: distance() || 1, base: useSheetZoomStore.getState().zoom, zoom: useSheetZoomStore.getState().zoom };
        swallowClick = true;
        return;
      }
      if (pointers.size > 2) {
        endPinch();
        return;
      }
      const touch = e.pointerType === 'touch';
      press = {
        id: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        touch,
        armed: !touch,
        measure: renderer?.measureAtPoint(e.clientX, e.clientY) ?? null,
        dragging: false,
        previewing: false,
        loop: null,
      };
      if (touch) {
        longPress = setTimeout(() => {
          longPress = null;
          if (!press) return;
          press.armed = true;
          // Feedback that the drag is armed: the pressed bar as a one-bar loop, and a short buzz.
          if (press.measure !== null) {
            const { bars, positionBeat } = useTransportStore.getState();
            const loop = loopForDrag(bars, press.measure, press.measure, positionBeat);
            if (loop) {
              press.previewing = true;
              latest.current.onPreview(loop);
            }
          }
          try {
            (globalThis.navigator as (Navigator & { vibrate?: (ms: number) => boolean }) | undefined)?.vibrate?.(10);
          } catch {
            // Vibration is a nicety.
          }
        }, LONG_PRESS_MS);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, { ...p, mouse: e.pointerType === 'mouse' });
      if (pinch) {
        const zoom = clampZoom(pinch.base * (distance() / pinch.startDistance));
        pinch.zoom = zoom;
        setCanvasScale(zoom / pinch.base);
        return;
      }
      if (!press || press.id !== e.pointerId) return;
      const moved = Math.hypot(p.x - press.start.x, p.y - press.start.y);
      if (!press.armed) {
        // A touch that moves before the long-press is a scroll: let the page have it.
        if (moved >= DRAG_THRESHOLD_PX) endPress();
        return;
      }
      if (!press.dragging) {
        const otherBar = renderer !== null && press.measure !== null && renderer.measureAtPoint(p.x, p.y) !== press.measure;
        if (moved <= DRAG_THRESHOLD_PX && !otherBar) return;
        if (press.measure === null) return endPress();
        press.dragging = true;
        swallowClick = true;
        try {
          host.setPointerCapture(e.pointerId);
        } catch {
          // Capture is a nicety (the drag still ends on pointerup over the stage).
        }
      }
      const loop = dragLoop(p);
      if (loop) {
        press.loop = loop;
        latest.current.onPreview(loop);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pinch) return endPinch();
      if (!press || press.id !== e.pointerId) return;
      const { dragging } = press;
      const loop = dragging ? (dragLoop({ x: e.clientX, y: e.clientY }) ?? press.loop) : null;
      endPress();
      if (loop) latest.current.onLoop(loop);
    };

    const onPointerCancel = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pinch) return endPinch();
      if (press?.id === e.pointerId) endPress();
    };

    // Capture lost without a pointerup over the stage: forget the pointer.
    const onLostCapture = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pinch) return endPinch();
      if (press?.id === e.pointerId) endPress();
    };

    const onClick = (e: MouseEvent) => {
      if (swallowClick) {
        swallowClick = false;
        return;
      }
      if (onButton(e.target)) return;
      latest.current.onTap(e.clientX, e.clientY);
    };

    // Once a touch drag is armed, the page must not scroll under it.
    const onTouchMove = (e: TouchEvent) => {
      if (pinch || (press?.touch && press.armed)) e.preventDefault();
    };
    // A long-press must not open the context menu (or select text) mid-drag.
    const onContextMenu = (e: Event) => {
      if (press?.touch) e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1;
      if (e.timeStamp - wheelAt > WHEEL_IDLE_MS) wheelDelta = 0;
      wheelAt = e.timeStamp;
      wheelDelta += e.deltaY * unit;
      if (Math.abs(wheelDelta) < WHEEL_STEP_DELTA) return;
      const direction = wheelDelta < 0 ? 1 : -1;
      wheelDelta = 0;
      const store = useSheetZoomStore.getState();
      store.setZoom(nextZoom(store.zoom, direction));
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', onPointerUp);
    host.addEventListener('pointercancel', onPointerCancel);
    host.addEventListener('lostpointercapture', onLostCapture);
    host.addEventListener('click', onClick);
    host.addEventListener('touchmove', onTouchMove, { passive: false });
    host.addEventListener('contextmenu', onContextMenu);
    host.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      clearLongPress();
      if (press?.dragging || press?.previewing) latest.current.onPreview(null);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', onPointerUp);
      host.removeEventListener('pointercancel', onPointerCancel);
      host.removeEventListener('lostpointercapture', onLostCapture);
      host.removeEventListener('click', onClick);
      host.removeEventListener('touchmove', onTouchMove);
      host.removeEventListener('contextmenu', onContextMenu);
      host.removeEventListener('wheel', onWheel);
    };
  }, [renderer, stage, canvas]);
}
