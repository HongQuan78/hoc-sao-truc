import { act, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { TimelineBar } from '../../core/musicxml';
import { INITIAL_TRANSPORT_STATE, useTransportStore } from '../transport';
import { handleTarget, loopBoxes, movedLoop, useSheetLoop } from './use-sheet-loop';

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

const bar = (measureIndex: number, startBeat: number): TimelineBar => ({
  measureIndex,
  measureLabel: String(measureIndex + 1),
  passIndex: 0,
  startBeat,
  lengthBeat: 4,
  beats: 4,
  beatType: 4,
});

/**
 * Two bars per line: measure m at x = 100·(m mod 2), y = 400·⌊m/2⌋, 100×60; measure = ⌊x/100⌋ + 2·⌊y/400⌋.
 * Its staff lines run from y + 10 to y + 50 and its label rows end at y + 90 (1sp = 10px).
 */
function fakeRenderer(): SheetRenderer {
  const el = (r: DOMRect) => {
    const d = document.createElement('div');
    d.getBoundingClientRect = () => r;
    return d;
  };
  return {
    render: vi.fn(),
    setZoom: vi.fn(),
    measureAtPoint: vi.fn((x: number, y: number) => Math.min(1, Math.floor(x / 100)) + 2 * Math.floor(y / 400)),
    keyAt: vi.fn(),
    drawnNotes: () => [],
    elementFor: () => null,
    measureElementFor: (m) => (m > 5 ? null : el(rect(100 * (m % 2), 400 * Math.floor(m / 2), 100, 60))),
    staffSpace: () => 10,
    staffBandFor: (m) => {
      if (m > 5) return null;
      const y = 400 * Math.floor(m / 2);
      return { left: 100 * (m % 2), right: 100 * (m % 2) + 100, top: y + 10, bottom: y + 50, labelsBottom: y + 90 };
    },
    headFor: () => null,
    labelsFor: () => [],
    noteAtPoint: vi.fn(),
    dispose: vi.fn(),
  };
}

let preview: ((l: { startMeasure: number; endMeasure: number } | null) => void) | null = null;

function Harness({ onLoop }: { onLoop: (l: { startMeasure: number; endMeasure: number }) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const handleA = useRef<HTMLButtonElement>(null);
  const handleB = useRef<HTMLButtonElement>(null);
  const loop = useSheetLoop(fakeRenderer(), 1, { stage, band, handleA, handleB }, onLoop);
  preview = loop.preview;
  return (
    <div ref={stage}>
      <div ref={band} data-testid="band" />
      <button ref={handleA} type="button" hidden data-testid="a" {...loop.handleProps('a')} />
      <button ref={handleB} type="button" hidden data-testid="b" {...loop.handleProps('b')} />
    </div>
  );
}

const BARS = [0, 1, 2, 3, 4, 5].map((m) => bar(m, 4 * m));

beforeEach(() => {
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE, bars: BARS, loop: { startMeasure: 1, endMeasure: 3 } });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 800, 1200));
});
afterEach(() => {
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
});

describe('app/sheet loop helpers (story 22)', () => {
  it('one box per line the bars span', () => {
    expect(loopBoxes([rect(100, 0, 100, 60), rect(0, 400, 100, 60), rect(100, 405, 100, 50)])).toEqual([
      { left: 100, top: 0, width: 100, height: 60 },
      { left: 0, top: 400, width: 200, height: 60 },
    ]);
    expect(loopBoxes([])).toEqual([]);
  });

  it('a dropped handle picks the play of the measure on its side of the other end', () => {
    const repeat = [0, 1, 2, 1, 2, 3].map((measureIndex) => ({ measureIndex }));
    expect(handleTarget(repeat, 2, 'b', 1)).toBe(3);
    expect(handleTarget(repeat, 4, 'a', 1)).toBe(3);
    expect(handleTarget(repeat, 2, 'a', 1)).toBe(1);
    expect(handleTarget(repeat, 4, 'b', 0)).toBe(0);
    expect(handleTarget(repeat, 0, 'b', 9)).toBeNull();
  });

  it('← / → move one end a bar, kept on the timeline; past the other end the roles swap', () => {
    const loop = { startMeasure: 1, endMeasure: 3 };
    expect(movedLoop(loop, 'b', 1, 6)).toEqual({ startMeasure: 1, endMeasure: 4 });
    expect(movedLoop(loop, 'a', -1, 6)).toEqual({ startMeasure: 0, endMeasure: 3 });
    expect(movedLoop({ startMeasure: 0, endMeasure: 5 }, 'a', -1, 6)).toEqual({ startMeasure: 0, endMeasure: 5 });
    expect(movedLoop({ startMeasure: 2, endMeasure: 2 }, 'a', 1, 6)).toEqual({ startMeasure: 2, endMeasure: 3 });
  });
});

describe('app/sheet loop band (story 22)', () => {
  it('draws one region per line from 1.6sp above the staff through the label rows, edges on the loop ends, flags on top', () => {
    const { getByTestId } = render(<Harness onLoop={vi.fn()} />);
    const band = getByTestId('band');
    const box = (el: Element) => [(el as HTMLElement).style.left, (el as HTMLElement).style.top, (el as HTMLElement).style.width, (el as HTMLElement).style.height];
    const rects = band.querySelectorAll('[data-testid="sheet-loop"]');
    expect(rects).toHaveLength(2);
    // Top: the staff top (10) − 1.6sp; bottom: the label rows (90) + 0.4sp.
    expect(box(rects[0])).toEqual(['100px', '-6px', '100px', '100px']);
    expect(box(rects[1])).toEqual(['0px', '394px', '200px', '100px']);
    // One 0.16sp edge per loop end (A on its first line, B on its last), not at the line break.
    const edges = band.querySelectorAll('.sheet__loop-edge');
    expect([...edges].map((e) => e.className)).toEqual(['sheet__loop-edge sheet__loop-edge--a', 'sheet__loop-edge sheet__loop-edge--b']);
    expect(box(edges[0])).toEqual(['99.2px', '-6px', '1.6px', '100px']);
    expect(box(edges[1])).toEqual(['199.2px', '394px', '1.6px', '100px']);
    // The flags' centres: 1.7 × 1.6sp, sitting on the region top, A reaching right of its edge, B left.
    const a = getByTestId('a');
    const b = getByTestId('b');
    expect([a.hidden, a.style.left, a.style.top, a.dataset.bar]).toEqual([false, '107.7px', '-14px', '1']);
    expect([b.hidden, b.style.left, b.style.top, b.dataset.bar]).toEqual([false, '192.3px', '386px', '3']);

    act(() => useTransportStore.setState({ loop: null }));
    expect(band.children).toHaveLength(0);
    expect(a.hidden).toBe(true);
    expect(b.hidden).toBe(true);
  });

  it('a preview is drawn over the store loop until cleared', () => {
    const { getByTestId } = render(<Harness onLoop={vi.fn()} />);
    act(() => preview!({ startMeasure: 4, endMeasure: 5 }));
    expect(getByTestId('band').dataset.loop).toBe('4-5');
    act(() => preview!(null));
    expect(getByTestId('band').dataset.loop).toBe('1-3');
  });

  it('dragging the B handle to another bar moves B; past A the roles swap', () => {
    const onLoop = vi.fn();
    const { getByTestId } = render(<Harness onLoop={onLoop} />);
    const b = getByTestId('b');
    // B is centred on bar 3's right edge (x 200) at its top (y 400); pressed 5px right of centre.
    b.getBoundingClientRect = () => rect(178, 378, 44, 44);
    fireEvent.pointerDown(b, { pointerId: 3, button: 0, clientX: 205, clientY: 400 });
    fireEvent.pointerMove(b, { pointerId: 3, clientX: 155, clientY: 800 });
    expect(getByTestId('band').dataset.loop).toBe('1-5');
    fireEvent.pointerUp(b, { pointerId: 3, clientX: 155, clientY: 800 });
    expect(onLoop).toHaveBeenLastCalledWith({ startMeasure: 1, endMeasure: 5 });

    fireEvent.pointerDown(b, { pointerId: 4, button: 0, clientX: 200, clientY: 400 });
    fireEvent.pointerUp(b, { pointerId: 4, clientX: 50, clientY: 10 });
    expect(onLoop).toHaveBeenLastCalledWith({ startMeasure: 0, endMeasure: 1 });
  });

  it('a press on a handle without a drag changes nothing (no commit, no off-by-one preview)', () => {
    const onLoop = vi.fn();
    const { getByTestId } = render(<Harness onLoop={onLoop} />);
    for (const [id, testid, box] of [[5, 'a', rect(78, -22, 44, 44)], [6, 'b', rect(178, 378, 44, 44)]] as const) {
      const handle = getByTestId(testid);
      handle.getBoundingClientRect = () => box;
      const cx = box.left + 22;
      const cy = box.top + 22;
      // Pressed on the handle's outer half, over the neighbouring bar.
      const x = testid === 'a' ? cx - 10 : cx + 10;
      fireEvent.pointerDown(handle, { pointerId: id, button: 0, clientX: x, clientY: cy });
      fireEvent.pointerMove(handle, { pointerId: id, clientX: x + 3, clientY: cy + 2 });
      expect(getByTestId('band').dataset.loop).toBe('1-3');
      fireEvent.pointerUp(handle, { pointerId: id, clientX: x + 3, clientY: cy + 2 });
    }
    expect(onLoop).not.toHaveBeenCalled();
  });

  it('← / → on a focused handle move it one bar and stop the transport shortcut', () => {
    const onLoop = vi.fn();
    const { getByTestId } = render(<Harness onLoop={onLoop} />);
    const right = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    act(() => {
      getByTestId('b').dispatchEvent(right);
    });
    expect(right.defaultPrevented).toBe(true);
    expect(onLoop).toHaveBeenLastCalledWith({ startMeasure: 1, endMeasure: 4 });
    fireEvent.keyDown(getByTestId('a'), { key: 'ArrowLeft' });
    expect(onLoop).toHaveBeenLastCalledWith({ startMeasure: 0, endMeasure: 3 });
  });
});
