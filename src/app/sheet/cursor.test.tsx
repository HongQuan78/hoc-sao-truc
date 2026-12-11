import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { TimelineBar } from '../../core/musicxml';
import { INITIAL_TRANSPORT_STATE, useTransportStore } from '../transport';
import { useSheetCursor } from './use-sheet-cursor';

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
 * Notes "m:b:0" drawn at x = 100·m + 20·b + 10 (10 wide) on line y = 400·⌊m/2⌋; measures 100 wide, 60 tall;
 * the staff lines of measure m from y = 400·⌊m/2⌋ + 15 to + 55 (1sp = 10px).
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
    measureAtPoint: vi.fn(() => null),
    keyAt: vi.fn(),
    drawnNotes: () => [],
    elementFor: (key) => {
      const [m, b] = key.split(':').map(Number);
      return m > 5 ? null : el(rect(100 * m + 20 * b + 10, 400 * Math.floor(m / 2) + 20, 10, 10));
    },
    measureElementFor: (m) => (m > 5 ? null : el(rect(100 * m, 400 * Math.floor(m / 2), 100, 60))),
    staffSpace: () => 10,
    staffBandFor: (m) => {
      if (m > 5) return null;
      const top = 400 * Math.floor(m / 2) + 15;
      return { left: 100 * m, right: 100 * m + 100, top, bottom: top + 40, labelsBottom: top + 80 };
    },
    headFor: (key) => {
      const [m, b] = key.split(':').map(Number);
      return m > 5 ? null : el(rect(100 * m + 20 * b + 10, 400 * Math.floor(m / 2) + 20, 10, 10));
    },
    labelsFor: (key) => labels(key),
    noteAtPoint: vi.fn((x: number) => (x < 50 ? '0:0:0' : null)),
    dispose: vi.fn(),
  };
}

/** One name label element per note key (made on first ask). */
const labelEls = new Map<string, Element>();
const labels = (key: string): Element[] => {
  const short = key.split(':').slice(0, 2).join(':');
  if (!labelEls.has(short)) labelEls.set(short, document.createElementNS('http://www.w3.org/2000/svg', 'text'));
  return [labelEls.get(short)!];
};

let keyAtPoint: ((x: number, y: number) => string | null) | null = null;

function Harness({ renderer, drawn = 1 }: { renderer: SheetRenderer | null; drawn?: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const wash = useRef<HTMLDivElement>(null);
  keyAtPoint = useSheetCursor(renderer, drawn, { stage, cursor, wash }, { nameLine: 0 });
  return (
    <div ref={stage} data-testid="stage">
      <div ref={wash} data-testid="wash" hidden />
      <div ref={cursor} data-testid="cursor" hidden />
    </div>
  );
}

beforeEach(() => {
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE, bars: [bar(0, 0), bar(1, 4), bar(2, 8), bar(3, 12)], currentNoteKey: '0:0:0' });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 800, 1200));
  Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true });
});
afterEach(() => {
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe('app/sheet cursor projection (AD-7)', () => {
  it('places a 0.22sp bar and a 2.3sp wash at the current note, 1.1sp above to 1.2sp below the staff only', () => {
    const { getByTestId } = render(<Harness renderer={fakeRenderer()} />);
    const cursor = getByTestId('cursor');
    const wash = getByTestId('wash');
    expect(cursor.hidden).toBe(false);
    expect(cursor.dataset.key).toBe('0:0:0');
    expect(cursor.style.width).toBe('2.2px');
    // Head centre x 15: the wash is centred on it, the bar is its left edge.
    expect([cursor.style.left, cursor.style.top, cursor.style.height]).toEqual(['3.5px', '4px', '63px']);
    expect([wash.style.left, wash.style.top, wash.style.width, wash.style.height]).toEqual(['3.5px', '4px', '23px', '63px']);

    act(() => useTransportStore.setState({ currentNoteKey: '1:2:0', positionBeat: 6 }));
    expect(cursor.dataset.key).toBe('1:2:0');
    expect(cursor.style.left).toBe('143.5px');
    expect(wash.dataset.measure).toBe('1');
  });

  it('never reaches the label row: the bottom stays at the staff bottom + 1.2sp, on every line', () => {
    const renderer = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    const cursor = getByTestId('cursor');
    for (const key of ['0:0:0', '1:1:0', '2:0:0', '3:3:0', '5:1:0']) {
      act(() => useTransportStore.setState({ currentNoteKey: key }));
      const band = renderer.staffBandFor(Number(key.split(':')[0]))!;
      const bottom = parseFloat(cursor.style.top) + parseFloat(cursor.style.height);
      expect(bottom).toBeLessThanOrEqual(band.bottom + 1.2 * 10 + 0.01);
      expect(bottom).toBeLessThan(band.labelsBottom - 20);
    }
  });

  it('without a staff band, the bar box gives the top and the bottom stops 1.2sp under the notehead', () => {
    const renderer: SheetRenderer = { ...fakeRenderer(), staffBandFor: () => null };
    const { getByTestId } = render(<Harness renderer={renderer} />);
    const cursor = getByTestId('cursor');
    // Bar box 0–60 (it covers the labels); head 20–30, so the bottom is 30 + 12.
    expect([cursor.style.top, cursor.style.height]).toEqual(['0px', '42px']);
  });

  it('marks the current note name (primary-strong) and moves the mark with the cursor', () => {
    render(<Harness renderer={fakeRenderer()} />);
    expect(labels('0:0:0')[0].classList.contains('sheet-label--current')).toBe(true);
    act(() => useTransportStore.setState({ currentNoteKey: '1:2:0', positionBeat: 6 }));
    expect(labels('0:0:0')[0].classList.contains('sheet-label--current')).toBe(false);
    expect(labels('1:2:0')[0].classList.contains('sheet-label--current')).toBe(true);
  });

  it('the wash names the source measure when the timeline revisits it (repeats)', () => {
    useTransportStore.setState({ bars: [bar(0, 0), bar(1, 4), bar(1, 8)], currentNoteKey: '1:1:1', positionBeat: 9 });
    const { getByTestId } = render(<Harness renderer={fakeRenderer()} />);
    expect(getByTestId('wash').dataset.measure).toBe('1');
    expect(getByTestId('wash').style.left).toBe('123.5px');
  });

  it('hides the overlays without a drawing or a drawn note', () => {
    const { getByTestId, rerender } = render(<Harness renderer={null} />);
    expect(getByTestId('cursor').hidden).toBe(true);
    rerender(<Harness renderer={fakeRenderer()} />);
    act(() => useTransportStore.setState({ currentNoteKey: '9:0:0' }));
    expect(getByTestId('cursor').hidden).toBe(true);
  });

  it('while playing, a cursor below the top third scrolls its line up (smooth, or a jump under reduced motion)', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    render(<Harness renderer={fakeRenderer()} />);
    act(() => useTransportStore.setState({ playing: true, currentNoteKey: '1:0:0', positionBeat: 4 }));
    expect(scrollBy).not.toHaveBeenCalled(); // line 1 is in the top third
    act(() => useTransportStore.setState({ currentNoteKey: '2:0:0', positionBeat: 8 }));
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 404 - 900 * 0.12, behavior: 'smooth' });
    act(() => useTransportStore.setState({ currentNoteKey: '2:1:0', positionBeat: 9 }));
    expect(scrollBy).toHaveBeenCalledTimes(1); // same line: no scroll

    (window as { matchMedia?: unknown }).matchMedia = (q: string) => ({ matches: q.includes('reduce') });
    act(() => useTransportStore.setState({ currentNoteKey: '4:0:0', positionBeat: 12 }));
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 804 - 900 * 0.12, behavior: 'auto' });
  });

  it('a new run brings the cursor back even on the line it was last scrolled to', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    render(<Harness renderer={fakeRenderer()} />);
    act(() => useTransportStore.setState({ playing: true, currentNoteKey: '2:0:0', positionBeat: 8 }));
    expect(scrollBy).toHaveBeenCalledTimes(1);
    act(() => useTransportStore.setState({ playing: false }));
    act(() => useTransportStore.setState({ playing: true }));
    expect(scrollBy).toHaveBeenCalledTimes(2);
  });

  it('does not scroll while stopped', () => {
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    render(<Harness renderer={fakeRenderer()} />);
    act(() => useTransportStore.setState({ currentNoteKey: '4:0:0', positionBeat: 12 }));
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('keyAtPoint asks the renderer for the note under a tap', () => {
    const renderer = fakeRenderer();
    render(<Harness renderer={renderer} />);
    expect(keyAtPoint!(10, 10)).toBe('0:0:0');
    expect(keyAtPoint!(400, 10)).toBeNull();
    expect(renderer.noteAtPoint).toHaveBeenCalledWith(10, 10);
  });

  it('zoom while playing: a redraw (drawn bump) re-places the cursor from the new rects; playback is untouched', () => {
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    let scale = 1;
    const base = fakeRenderer();
    const el = (r: DOMRect) => {
      const d = document.createElement('div');
      d.getBoundingClientRect = () => r;
      return d;
    };
    // The same renderer draws bigger after the zoom: every rect scales, and so does the staff space.
    const renderer: SheetRenderer = {
      ...base,
      staffSpace: () => 10 * scale,
      headFor: (key) => renderer.elementFor(key),
      staffBandFor: (m) => {
        const b = base.staffBandFor(m)!;
        return { left: b.left * scale, right: b.right * scale, top: b.top * scale, bottom: b.bottom * scale, labelsBottom: b.labelsBottom * scale };
      },
      elementFor: (key) => {
        const r = base.elementFor(key)!.getBoundingClientRect();
        return el(rect(r.left * scale, r.top * scale, r.width * scale, r.height * scale));
      },
      measureElementFor: (m) => {
        const r = base.measureElementFor(m)!.getBoundingClientRect();
        return el(rect(r.left * scale, r.top * scale, r.width * scale, r.height * scale));
      },
    };
    act(() => useTransportStore.setState({ playing: true, currentNoteKey: '1:2:0', positionBeat: 6 }));
    const { getByTestId, rerender } = render(<Harness renderer={renderer} drawn={1} />);
    const cursor = getByTestId('cursor');
    expect(cursor.style.left).toBe('143.5px');
    const playing = useTransportStore.getState();

    scale = 2;
    rerender(<Harness renderer={renderer} drawn={2} />);
    expect(cursor.style.left).toBe(`${155 * 2 - 23}px`);
    expect(getByTestId('wash').style.width).toBe('46px');
    expect(cursor.dataset.key).toBe('1:2:0');
    const after = useTransportStore.getState();
    expect([after.playing, after.positionBeat, after.currentNoteKey]).toEqual([playing.playing, playing.positionBeat, playing.currentNoteKey]);
    expect(after.playing).toBe(true);
  });

  it('while playing on a sheet wider than its card, the card scrolls sideways to keep the cursor in view', () => {
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const card = document.createElement('div');
    card.className = 'sheet';
    Object.defineProperty(card, 'scrollWidth', { value: 900, configurable: true });
    Object.defineProperty(card, 'clientWidth', { value: 300, configurable: true });
    card.getBoundingClientRect = () => rect(0, 0, 300, 1200);
    const scrollBy = vi.fn();
    card.scrollBy = scrollBy as unknown as typeof card.scrollBy;
    document.body.append(card);
    render(<Harness renderer={fakeRenderer()} />, { container: card });

    act(() => useTransportStore.setState({ currentNoteKey: '4:0:0', positionBeat: 12 }));
    expect(scrollBy).not.toHaveBeenCalled(); // stopped: no follow
    act(() => useTransportStore.setState({ playing: true, currentNoteKey: '1:0:0', positionBeat: 4 }));
    expect(scrollBy).not.toHaveBeenCalled(); // x 110: inside the card
    act(() => useTransportStore.setState({ currentNoteKey: '4:0:0', positionBeat: 12 }));
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 410 - 300 * 0.25, behavior: 'smooth' });

    (window as { matchMedia?: unknown }).matchMedia = (q: string) => ({ matches: q.includes('reduce') });
    act(() => useTransportStore.setState({ currentNoteKey: '5:0:0', positionBeat: 16 }));
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 510 - 300 * 0.25, behavior: 'auto' });
    card.remove();
  });
  it('inside a scrolling stage (story 29: the document never scrolls), the stage scrolls the line up, not the window', () => {
    const winScroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const scroller = document.createElement('div');
    scroller.style.overflowY = 'auto';
    Object.defineProperty(scroller, 'scrollHeight', { value: 3000, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 600, configurable: true });
    scroller.getBoundingClientRect = () => rect(0, 0, 800, 600);
    const scrollBy = vi.fn();
    scroller.scrollBy = scrollBy as unknown as typeof scroller.scrollBy;
    document.body.append(scroller);
    render(<Harness renderer={fakeRenderer()} />, { container: scroller });

    act(() => useTransportStore.setState({ playing: true, currentNoteKey: '1:0:0', positionBeat: 4 }));
    expect(scrollBy).not.toHaveBeenCalled(); // line 1 (top 4) is in the stage's top third
    act(() => useTransportStore.setState({ currentNoteKey: '2:0:0', positionBeat: 8 }));
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 404 - 600 * 0.12, behavior: 'smooth' });
    expect(winScroll).not.toHaveBeenCalled();
    scroller.remove();
  });
});
