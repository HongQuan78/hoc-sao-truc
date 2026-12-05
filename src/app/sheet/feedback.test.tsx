import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import type { NoteResult, NoteState } from '../../core/schemas';
import { INITIAL_PRACTICE_STATE, usePracticeStore } from '../practice/store';
import { resultAt, useSheetFeedback, type ChipPlacement, type FeedbackStyler } from './use-sheet-feedback';

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

/** Notes "m:b" drawn at x = 100·m + 20·b, y = 50; bars 100 wide at y = 30. A new drawing makes new elements. */
function fakeRenderer() {
  let generation = 0;
  const cache = new Map<string, Element>();
  const el = (r: DOMRect) => {
    const d = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    d.getBoundingClientRect = () => r;
    return d;
  };
  const renderer: SheetRenderer = {
    render: vi.fn(),
    setZoom: vi.fn(),
    measureAtPoint: vi.fn(() => null),
    keyAt: vi.fn(),
    drawnNotes: () => [],
    elementFor: (key) => {
      const [m, b] = key.split(':').map(Number);
      const k = `${generation}:${m}:${b}`;
      if (!cache.has(k)) cache.set(k, el(rect(100 * m + 20 * b, 50, 10, 10)));
      return cache.get(k)!;
    },
    measureElementFor: (m) => el(rect(100 * m, 30, 100, 60)),
    noteAtPoint: vi.fn(),
    dispose: vi.fn(),
  };
  return { renderer, redraw: () => generation++ };
}

const styleOf: FeedbackStyler = (state: NoteState, octaveDir) => ({
  glyph: state === 'octave' ? (octaveDir === -1 ? '↓8' : '↑8') : state === 'correct' ? '✓' : state === 'offpitch' ? '∿' : '✕',
  tone: state === 'missed' ? 'wrong' : state,
});

const row = (noteKey: string, state: NoteState, measuredMidi = 79, expectedMidi = 79): NoteResult => ({
  sessionId: 'r',
  noteKey,
  measureIndex: Number(noteKey.split(':')[0]),
  expectedMidi,
  measuredMidi,
  centsFromTarget: 0,
  state,
  onsetMs: null,
});

let chips: ChipPlacement[] = [];

function Harness({ renderer, drawn = 1 }: { renderer: SheetRenderer | null; drawn?: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const badges = useRef<HTMLDivElement>(null);
  chips = useSheetFeedback(renderer, drawn, { stage, badges }, styleOf);
  return (
    <div ref={stage} data-testid="stage">
      <div ref={badges} data-testid="badges" />
    </div>
  );
}

beforeEach(() => {
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 800, 600));
});
afterEach(() => {
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
});

describe('app/sheet live note colouring (story 8)', () => {
  it('a tone class on each attempted note, a glyph badge above every non-green note', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        noteKeys: ['0:0:0', '0:1:0', '0:2:0', '0:3:0'],
        results: {
          '0:0:0': row('0:0:0', 'correct'),
          '0:1:0': row('0:1:0', 'offpitch'),
          '0:2:0': row('0:2:0', 'wrong', 81),
          '0:3:0': row('0:3:0', 'octave', 67, 79),
        },
      }),
    );
    expect(renderer.elementFor('0:0:0')!.getAttribute('class')).toBe('sheet-note sheet-note--correct');
    expect(renderer.elementFor('0:1:0')!.classList.contains('sheet-note--offpitch')).toBe(true);
    expect(renderer.elementFor('0:2:0')!.getAttribute('data-feedback')).toBe('wrong');
    const badges = [...getByTestId('badges').children] as HTMLElement[];
    expect(badges.map((b) => [b.dataset.key, b.textContent, b.className])).toEqual([
      ['0:1', '∿', 'sheet-badge sheet-badge--offpitch'],
      ['0:2', '✕', 'sheet-badge sheet-badge--wrong'],
      ['0:3', '↓8', 'sheet-badge sheet-badge--octave'],
    ]);
    // Centred above the note: x = 20·b + 5, y = note top − 4.
    expect([badges[0].style.left, badges[0].style.top]).toEqual(['25px', '46px']);
  });

  it('the live attempt shows on the current note; a later pass of a repeat wins its drawn note', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        noteKeys: ['0:0:0', '0:0:1', '0:1:0'],
        results: { '0:0:0': row('0:0:0', 'wrong'), '0:0:1': row('0:0:1', 'correct') },
        live: { noteKey: '0:1:0', evaluation: { state: 'octave', octaveDir: 1, cents: 3 } },
      }),
    );
    expect(renderer.elementFor('0:0:0')!.classList.contains('sheet-note--correct')).toBe(true);
    expect(renderer.elementFor('0:1:0')!.classList.contains('sheet-note--octave')).toBe(true);
    expect(getByTestId('badges').textContent).toBe('↑8');
  });

  it('a new run clears the colouring', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() => usePracticeStore.setState({ noteKeys: ['0:0:0'], results: { '0:0:0': row('0:0:0', 'wrong') } }));
    act(() => usePracticeStore.setState({ results: {}, live: null }));
    expect(renderer.elementFor('0:0:0')!.getAttribute('class')).toBe('');
    expect(getByTestId('badges').children).toHaveLength(0);
  });

  it('reapplies after a redraw (new SVG elements)', () => {
    const { renderer, redraw } = fakeRenderer();
    const { rerender } = render(<Harness renderer={renderer} drawn={1} />);
    act(() => usePracticeStore.setState({ noteKeys: ['1:0:0'], results: { '1:0:0': row('1:0:0', 'wrong') } }));
    const before = renderer.elementFor('1:0:0')!;
    redraw();
    const after = renderer.elementFor('1:0:0')!;
    expect(after).not.toBe(before);
    expect(after.classList.contains('sheet-note--wrong')).toBe(false);
    rerender(<Harness renderer={renderer} drawn={2} />);
    expect(after.classList.contains('sheet-note--wrong')).toBe(true);
  });

  it('reapplies after a resize (OSMD autoResize redraw without a new drawn count)', () => {
    vi.useFakeTimers();
    try {
      const { renderer, redraw } = fakeRenderer();
      const { getByTestId } = render(<Harness renderer={renderer} drawn={1} />);
      act(() => usePracticeStore.setState({ noteKeys: ['1:0:0'], results: { '1:0:0': row('1:0:0', 'wrong') } }));
      redraw();
      const after = renderer.elementFor('1:0:0')!;
      expect(after.classList.contains('sheet-note--wrong')).toBe(false);
      act(() => {
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(400);
      });
      expect(after.classList.contains('sheet-note--wrong')).toBe(true);
      const badges = [...getByTestId('badges').children] as HTMLElement[];
      expect(badges).toHaveLength(1);
      expect([badges[0].dataset.key, badges[0].textContent, badges[0].style.left, badges[0].style.top]).toEqual(['1:0', '✕', '105px', '46px']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('places each chip at its bar (left edge, top)', () => {
    const { renderer } = fakeRenderer();
    render(<Harness renderer={renderer} />);
    act(() => usePracticeStore.setState({ chips: [{ bar: '2:0', measureIndex: 2, measureLabel: '3' }] }));
    expect(chips).toEqual([{ bar: '2:0', measureIndex: 2, measureLabel: '3', left: 200, top: 30 }]);
    act(() => usePracticeStore.setState({ chips: [] }));
    expect(chips).toEqual([]);
  });

  it('nothing without a drawing', () => {
    const { getByTestId } = render(<Harness renderer={null} />);
    act(() => usePracticeStore.setState({ noteKeys: ['0:0:0'], results: { '0:0:0': row('0:0:0', 'wrong') } }));
    expect(getByTestId('badges').children).toHaveLength(0);
  });
});

describe('app/sheet resultAt (story 14)', () => {
  it('returns the recorded result drawn at a key, a later pass winning, never the live attempt', () => {
    const p = {
      noteKeys: ['0:0:0', '0:1:0', '0:0:1'],
      results: { '0:0:0': row('0:0:0', 'wrong'), '0:0:1': row('0:0:1', 'offpitch'), '0:1:0': row('0:1:0', 'correct') },
    };
    expect(resultAt(p, '0:0:0')?.state).toBe('offpitch');
    expect(resultAt(p, '0:0:1')?.state).toBe('offpitch');
    expect(resultAt(p, '0:1:0')?.state).toBe('correct');
    expect(resultAt(p, '0:2:0')).toBeNull();
    expect(resultAt({ noteKeys: [], results: {} }, '0:0:0')).toBeNull();
  });
});
