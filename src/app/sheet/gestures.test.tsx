import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { TimelineBar } from '../../core/musicxml';
import { INITIAL_TRANSPORT_STATE, useTransportStore } from '../transport';
import { useSheetZoomStore } from './use-sheet';
import { LONG_PRESS_MS, loopForDrag, nextZoom, timelineBarFor, useSheetGestures, type SheetGestureHandlers } from './use-sheet-gestures';

const bar = (measureIndex: number, startBeat: number, passIndex = 0): TimelineBar => ({
  measureIndex,
  measureLabel: String(measureIndex + 1),
  passIndex,
  startBeat,
  lengthBeat: 4,
  beats: 4,
  beatType: 4,
});

/** Measures 0, 1, 2 then a repeat of 1, 2, then 3. */
const REPEAT = [bar(0, 0), bar(1, 4), bar(2, 8), bar(1, 12, 1), bar(2, 16, 1), bar(3, 20)];

describe('app/sheet gesture helpers (story 22)', () => {
  it('Ctrl+wheel steps 10% on the grid, inside 50–200%', () => {
    expect(nextZoom(1, 1)).toBe(1.1);
    expect(nextZoom(1, -1)).toBe(0.9);
    expect(nextZoom(2, 1)).toBe(2);
    expect(nextZoom(0.5, -1)).toBe(0.5);
    expect(nextZoom(1.93, 1)).toBe(2);
  });

  it('a source measure maps to its timeline bar in the cursor pass, else its first pass', () => {
    expect(timelineBarFor(REPEAT, 1, 0)).toBe(1);
    expect(timelineBarFor(REPEAT, 1, 13)).toBe(3); // cursor in the second pass
    expect(timelineBarFor(REPEAT, 3, 13)).toBe(5); // only one pass: its first
    expect(timelineBarFor(REPEAT, 9, 0)).toBeNull();
  });

  it('a drag loops A (cursor pass) to the first play of B at or after A; B before A swaps', () => {
    expect(loopForDrag(REPEAT, 0, 2, 0)).toEqual({ startMeasure: 0, endMeasure: 2 });
    expect(loopForDrag(REPEAT, 2, 1, 0)).toEqual({ startMeasure: 2, endMeasure: 3 }); // 1's next play is the repeat
    expect(loopForDrag(REPEAT, 1, 3, 13)).toEqual({ startMeasure: 3, endMeasure: 5 });
    expect(loopForDrag(REPEAT, 3, 0, 0)).toEqual({ startMeasure: 0, endMeasure: 5 });
    expect(loopForDrag(REPEAT, 0, 9, 0)).toBeNull();
  });
});

/** Bars 100 wide: measure = ⌊x / 100⌋. */
function fakeRenderer(): SheetRenderer {
  return {
    render: vi.fn(),
    setZoom: vi.fn(),
    measureAtPoint: vi.fn((x: number) => Math.max(0, Math.floor(x / 100))),
    keyAt: vi.fn(),
    drawnNotes: () => [],
    elementFor: () => null,
    measureElementFor: () => null,
    staffSpace: () => 10,
    staffBandFor: () => null,
    headFor: () => null,
    labelsFor: () => [],
    noteAtPoint: vi.fn(),
    dispose: vi.fn(),
  };
}

function Harness({ handlers }: { handlers: SheetGestureHandlers }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  useSheetGestures(fakeRenderer(), 1, { stage, canvas }, handlers);
  return (
    <div ref={stage} data-testid="stage">
      <div ref={canvas} data-testid="canvas" />
      <button type="button" data-testid="chip" />
    </div>
  );
}

/** A pointer event (jsdom has no PointerEvent constructor everywhere). */
function pointer(target: Element, type: string, x: number, id = 1, pointerType = 'mouse', y = 10): void {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.assign(e, { pointerId: id, pointerType });
  act(() => {
    target.dispatchEvent(e);
  });
}
const click = (target: Element, x: number) =>
  act(() => {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: 10 }));
  });

let handlers: { [K in keyof SheetGestureHandlers]: ReturnType<typeof vi.fn<SheetGestureHandlers[K]>> };

beforeEach(() => {
  handlers = { onTap: vi.fn<SheetGestureHandlers['onTap']>(), onLoop: vi.fn<SheetGestureHandlers['onLoop']>(), onPreview: vi.fn<SheetGestureHandlers['onPreview']>() };
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE, bars: REPEAT });
  useSheetZoomStore.setState({ zoom: 1 });
});
afterEach(() => {
  vi.useRealTimers();
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
});

describe('app/sheet gestures (story 22)', () => {
  it('a mouse drag across bars sets the loop, previews it, and is not a tap', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 50);
    pointer(stage, 'pointermove', 150);
    expect(handlers.onPreview).toHaveBeenLastCalledWith({ startMeasure: 0, endMeasure: 1 });
    pointer(stage, 'pointermove', 250);
    pointer(stage, 'pointerup', 250);
    click(stage, 250);
    expect(handlers.onLoop).toHaveBeenCalledWith({ startMeasure: 0, endMeasure: 2 });
    expect(handlers.onPreview).toHaveBeenLastCalledWith(null);
    expect(handlers.onTap).not.toHaveBeenCalled();
  });

  it('a drag inside one bar past 8px loops that bar; a press that moves < 8px stays a tap', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 10);
    pointer(stage, 'pointermove', 15);
    pointer(stage, 'pointerup', 15);
    click(stage, 15);
    expect(handlers.onLoop).not.toHaveBeenCalled();
    expect(handlers.onTap).toHaveBeenCalledWith(15, 10);

    pointer(stage, 'pointerdown', 10);
    pointer(stage, 'pointermove', 40);
    pointer(stage, 'pointerup', 40);
    click(stage, 40);
    expect(handlers.onLoop).toHaveBeenCalledWith({ startMeasure: 0, endMeasure: 0 });
    expect(handlers.onTap).toHaveBeenCalledTimes(1);
  });

  it('a drag right to left swaps A and B', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 350);
    pointer(stage, 'pointermove', 50);
    pointer(stage, 'pointerup', 50);
    expect(handlers.onLoop).toHaveBeenCalledWith({ startMeasure: 0, endMeasure: 5 });
  });

  it('events on a button inside the stage (a chip, a handle) are left to it', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const chip = getByTestId('chip');
    pointer(chip, 'pointerdown', 50);
    pointer(chip, 'pointermove', 250);
    pointer(chip, 'pointerup', 250);
    click(chip, 250);
    expect(handlers.onLoop).not.toHaveBeenCalled();
    expect(handlers.onTap).not.toHaveBeenCalled();
  });

  it('touch: moving before the long-press scrolls (no loop); after it, a drag loops', () => {
    vi.useFakeTimers();
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 50, 7, 'touch');
    pointer(stage, 'pointermove', 250, 7, 'touch');
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    pointer(stage, 'pointermove', 260, 7, 'touch');
    pointer(stage, 'pointerup', 260, 7, 'touch');
    expect(handlers.onLoop).not.toHaveBeenCalled();

    pointer(stage, 'pointerdown', 50, 8, 'touch');
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    const move = new Event('touchmove', { bubbles: true, cancelable: true });
    pointer(stage, 'pointermove', 250, 8, 'touch');
    stage.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true); // the page does not scroll under the drag
    pointer(stage, 'pointerup', 250, 8, 'touch');
    expect(handlers.onLoop).toHaveBeenCalledWith({ startMeasure: 0, endMeasure: 2 });
  });

  it('a mouse id left over from a release outside the stage never turns the next press into a pinch', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 50, 1); // released outside, no pointerup seen
    pointer(stage, 'pointerdown', 50, 2);
    pointer(stage, 'pointermove', 250, 2);
    pointer(stage, 'pointerup', 250, 2);
    expect(handlers.onLoop).toHaveBeenCalledWith({ startMeasure: 0, endMeasure: 2 });
    expect(useSheetZoomStore.getState().zoom).toBe(1);
  });

  it('touch: a lost capture forgets the pointer; an armed long-press previews its bar and buzzes, a release without a drag clears it', () => {
    vi.useFakeTimers();
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 50, 1, 'touch');
    pointer(stage, 'lostpointercapture', 50, 1, 'touch');
    pointer(stage, 'pointerdown', 250, 2, 'touch'); // alone again: a press, not a pinch
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(handlers.onPreview).toHaveBeenLastCalledWith({ startMeasure: 2, endMeasure: 2 });
    expect(vibrate).toHaveBeenCalledWith(10);
    pointer(stage, 'pointerup', 250, 2, 'touch');
    expect(handlers.onPreview).toHaveBeenLastCalledWith(null);
    expect(handlers.onLoop).not.toHaveBeenCalled();
    delete (navigator as { vibrate?: unknown }).vibrate;
  });

  it('a pointercancel (the browser took the scroll) aborts the press', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 50);
    pointer(stage, 'pointermove', 250);
    pointer(stage, 'pointercancel', 250);
    expect(handlers.onLoop).not.toHaveBeenCalled();
    expect(handlers.onPreview).toHaveBeenLastCalledWith(null);
  });

  it('Ctrl+wheel zooms one step per notch and blocks page zoom; a plain wheel scrolls', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    const wheel = (init: WheelEventInit) => {
      const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
      act(() => {
        stage.dispatchEvent(e);
      });
      return e;
    };
    expect(wheel({ deltaY: -100 }).defaultPrevented).toBe(false);
    expect(useSheetZoomStore.getState().zoom).toBe(1);
    expect(wheel({ deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true);
    expect(useSheetZoomStore.getState().zoom).toBe(1.1);
    wheel({ deltaY: 100, metaKey: true });
    wheel({ deltaY: 100, metaKey: true });
    expect(useSheetZoomStore.getState().zoom).toBe(0.9);
    for (let i = 0; i < 20; i++) wheel({ deltaY: 100, ctrlKey: true });
    expect(useSheetZoomStore.getState().zoom).toBe(0.5);
  });

  it('a third pointer ends the pinch at the last value; later moves change nothing', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 100, 1, 'touch');
    pointer(stage, 'pointerdown', 200, 2, 'touch');
    pointer(stage, 'pointermove', 220, 2, 'touch'); // distance 120/100 → 120%
    expect(useSheetZoomStore.getState().zoom).toBe(1);
    pointer(stage, 'pointerdown', 400, 3, 'touch');
    expect(useSheetZoomStore.getState().zoom).toBe(1.2);
    pointer(stage, 'pointermove', 500, 2, 'touch');
    pointer(stage, 'pointerup', 500, 2, 'touch');
    pointer(stage, 'pointerup', 400, 3, 'touch');
    pointer(stage, 'pointerup', 100, 1, 'touch');
    expect(useSheetZoomStore.getState().zoom).toBe(1.2);
    expect(handlers.onLoop).not.toHaveBeenCalled();
  });

  it('a pointercancel ends the pinch at the last value', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    pointer(stage, 'pointerdown', 100, 1, 'touch');
    pointer(stage, 'pointerdown', 200, 2, 'touch');
    pointer(stage, 'pointermove', 170, 2, 'touch'); // distance 70/100 → 70%
    pointer(stage, 'pointercancel', 170, 2, 'touch');
    expect(useSheetZoomStore.getState().zoom).toBe(0.7);
    pointer(stage, 'pointermove', 900, 1, 'touch');
    pointer(stage, 'pointerup', 900, 1, 'touch');
    expect(useSheetZoomStore.getState().zoom).toBe(0.7);
    expect(handlers.onLoop).not.toHaveBeenCalled();
  });

  it('a pinch scales the drawing live and sets the zoom on release, clamped', () => {
    const { getByTestId } = render(<Harness handlers={handlers} />);
    const stage = getByTestId('stage');
    const canvas = getByTestId('canvas');
    pointer(stage, 'pointerdown', 100, 1, 'touch');
    pointer(stage, 'pointerdown', 200, 2, 'touch');
    pointer(stage, 'pointermove', 250, 2, 'touch');
    expect(canvas.style.transform).toBe('scale(1.5)');
    expect(useSheetZoomStore.getState().zoom).toBe(1);
    pointer(stage, 'pointermove', 600, 2, 'touch'); // ×5 → clamped to 200%
    pointer(stage, 'pointerup', 600, 2, 'touch');
    expect(useSheetZoomStore.getState().zoom).toBe(2);
    pointer(stage, 'pointerup', 100, 1, 'touch');
    click(stage, 100);
    expect(handlers.onTap).not.toHaveBeenCalled();
    expect(handlers.onLoop).not.toHaveBeenCalled();
  });
});
