import { act, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetRenderer } from '../../adapters/score/osmd-renderer';
import { DEFAULT_SETTINGS, type NoteResult, type NoteState } from '../../core/schemas';
import { INITIAL_PRACTICE_STATE, usePracticeStore } from '../practice/store';
import { useSettingsStore } from '../stores/settings-store';
import { redSeaBars, resultAt, useSheetFeedback, type FeedbackStyler, type SheetFeedback } from './use-sheet-feedback';

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

const SVG = 'http://www.w3.org/2000/svg';

/**
 * Notes "m:b" drawn at x = 100·m + 20·b, y = 50 (10×10); bars 100 wide; the staff lines of every bar from
 * y = 40 to 80 (1sp = 10px) and its label rows down to y = 120. A new drawing makes new elements.
 */
function fakeRenderer() {
  let generation = 0;
  const cache = new Map<string, Element>();
  const el = (r: DOMRect) => {
    const d = document.createElementNS(SVG, 'g');
    d.getBoundingClientRect = () => r;
    return d;
  };
  const cached = (k: string, make: () => Element) => {
    if (!cache.has(k)) cache.set(k, make());
    return cache.get(k)!;
  };
  const renderer: SheetRenderer = {
    render: vi.fn(),
    setZoom: vi.fn(),
    measureAtPoint: vi.fn(() => null),
    keyAt: vi.fn(),
    drawnNotes: () => [],
    elementFor: (key) => {
      const [m, b] = key.split(':').map(Number);
      return cached(`${generation}:${m}:${b}`, () => el(rect(100 * m + 20 * b, 50, 10, 10)));
    },
    headFor: (key) => renderer.elementFor(key),
    labelsFor: (key) => {
      const [m, b] = key.split(':').map(Number);
      return [cached(`${generation}:${m}:${b}:label`, () => document.createElementNS(SVG, 'text'))];
    },
    measureElementFor: (m) => el(rect(100 * m, 30, 100, 60)),
    staffSpace: () => 10,
    staffBandFor: (m) => ({ left: 100 * m, right: 100 * m + 100, top: 40, bottom: 80, labelsBottom: 120 }),
    noteAtPoint: vi.fn(),
    dispose: vi.fn(),
  };
  return { renderer, redraw: () => generation++ };
}

const WORD: Record<NoteState, string> = {
  correct: 'note.state.correct',
  offpitch: 'note.state.offpitch',
  wrong: 'note.state.wrong',
  missed: 'note.state.missed',
  octave: 'note.state.octave',
};
const styleOf: FeedbackStyler = (state: NoteState, octaveDir) => ({
  glyph: state === 'octave' ? (octaveDir === -1 ? '↓8' : '↑8') : state === 'correct' ? '✓' : state === 'offpitch' ? '∿' : '✕',
  tone: state === 'missed' ? 'wrong' : state,
  wordKey: WORD[state],
  shape: state === 'correct' ? 'circle' : state === 'offpitch' ? 'diamond' : state === 'octave' ? 'pill' : 'square',
});

const row = (noteKey: string, state: NoteState, measuredMidi: number | null = 79, expectedMidi = 79, cents: number | null = 0): NoteResult => ({
  sessionId: 'r',
  noteKey,
  measureIndex: Number(noteKey.split(':')[0]),
  expectedMidi,
  measuredMidi,
  centsFromTarget: cents,
  state,
  onsetMs: null,
});

/** Six notes in bar 0 (keys 0:0 … 0:5) and four in bar 1. */
const KEYS = ['0:0:0', '0:1:0', '0:2:0', '0:3:0', '0:4:0', '0:5:0', '1:0:0', '1:1:0', '1:2:0', '1:3:0'];

let feedback: SheetFeedback | null = null;

function Harness({ renderer, drawn = 1 }: { renderer: SheetRenderer | null; drawn?: number }) {
  const stage = useRef<HTMLDivElement>(null);
  const badges = useRef<HTMLDivElement>(null);
  feedback = useSheetFeedback(renderer, drawn, { stage, badges }, styleOf, { nameLine: 0 });
  return (
    <div ref={stage} data-testid="stage">
      <div ref={badges} data-testid="badges" />
    </div>
  );
}

const marks = (layer: HTMLElement) => [...layer.querySelectorAll<HTMLElement>('.sheet-mark')];
const captions = (layer: HTMLElement) => [...layer.querySelectorAll<HTMLElement>('.sheet-caption')];

beforeEach(() => {
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 800, 600));
});
afterEach(() => {
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
});

describe('app/sheet feedback marks (story 28: shape + colour + word)', () => {
  it('every scored note: a tone class, a shaped mark 3.2sp above the staff, its label in the text tone and a caption', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        noteKeys: KEYS,
        results: {
          '0:0:0': row('0:0:0', 'correct'),
          '0:1:0': row('0:1:0', 'offpitch', 79.22, 79, 22),
          '0:2:0': row('0:2:0', 'wrong', 81),
          '0:3:0': row('0:3:0', 'octave', 67, 79),
        },
      }),
    );
    expect(renderer.elementFor('0:0:0')!.getAttribute('class')).toBe('sheet-note sheet-note--correct');
    expect(renderer.elementFor('0:1:0')!.classList.contains('sheet-note--offpitch')).toBe(true);
    expect(renderer.elementFor('0:2:0')!.getAttribute('data-feedback')).toBe('wrong');
    const layer = getByTestId('badges');
    expect(marks(layer).map((b) => [b.dataset.key, b.className, b.dataset.shape])).toEqual([
      ['0:0', 'sheet-mark sheet-mark--correct', 'circle'],
      ['0:1', 'sheet-mark sheet-mark--offpitch', 'diamond'],
      ['0:2', 'sheet-mark sheet-mark--wrong', 'square'],
      ['0:3', 'sheet-mark sheet-mark--octave', 'pill'],
    ]);
    // The octave pill carries its glyph as text; the others draw theirs.
    expect(marks(layer)[3].textContent).toBe('↓8');
    expect(marks(layer)[0].querySelector('svg path')).not.toBeNull();
    // Centred over the notehead (x = 20·b + 5), 3.2sp above the top line (40 − 32).
    expect([marks(layer)[1].style.left, marks(layer)[1].style.top]).toEqual(['25px', '8px']);
    expect(captions(layer).map((c) => c.textContent)).toEqual(['Đúng', 'Phô +22c', 'Sai · La', 'Quãng tám']);
    expect([captions(layer)[0].style.left, captions(layer)[0].style.top]).toEqual(['5px', '123px']);
    const label = renderer.labelsFor('0:2:0')[0];
    expect(label.getAttribute('class')).toBe('sheet-label sheet-label--wrong');
  });

  it('a missed note shares the wrong style; "Bỏ lỡ" names it; negative cents keep their sign', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        noteKeys: KEYS,
        results: { '0:0:0': row('0:0:0', 'missed', null), '0:1:0': row('0:1:0', 'offpitch', 78.85, 79, -15) },
      }),
    );
    const layer = getByTestId('badges');
    expect(marks(layer)[0].className).toBe('sheet-mark sheet-mark--wrong');
    expect(captions(layer).map((c) => c.textContent)).toEqual(['Bỏ lỡ', 'Phô −15c']);
  });

  it('the live attempt shows on the current note; a later pass of a repeat wins its drawn note', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        noteKeys: ['0:0:0', '0:0:1', '0:1:0', '0:2:0', '0:3:0'],
        results: { '0:0:0': row('0:0:0', 'wrong'), '0:0:1': row('0:0:1', 'correct') },
        live: { noteKey: '0:1:0', evaluation: { state: 'octave', octaveDir: 1, cents: 3 } },
      }),
    );
    expect(renderer.elementFor('0:0:0')!.classList.contains('sheet-note--correct')).toBe(true);
    expect(renderer.elementFor('0:1:0')!.classList.contains('sheet-note--octave')).toBe(true);
    expect(marks(getByTestId('badges')).map((m) => m.textContent)).toEqual(['', '↑8']);
  });

  it('a new run clears the colouring', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() => usePracticeStore.setState({ noteKeys: KEYS, results: { '0:0:0': row('0:0:0', 'wrong') } }));
    expect(renderer.labelsFor('0:0:0')[0].getAttribute('class')).toBe('sheet-label sheet-label--wrong');
    act(() => usePracticeStore.setState({ results: {}, live: null }));
    expect(renderer.elementFor('0:0:0')!.getAttribute('class')).toBe('');
    expect(renderer.labelsFor('0:0:0')[0].getAttribute('class')).toBe('');
    expect(getByTestId('badges').children).toHaveLength(0);
  });

  it('reapplies after a redraw (new SVG elements)', () => {
    const { renderer, redraw } = fakeRenderer();
    const { rerender } = render(<Harness renderer={renderer} drawn={1} />);
    act(() => usePracticeStore.setState({ noteKeys: KEYS, results: { '1:0:0': row('1:0:0', 'wrong') } }));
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
      act(() => usePracticeStore.setState({ noteKeys: KEYS, results: { '1:0:0': row('1:0:0', 'wrong') } }));
      redraw();
      const after = renderer.elementFor('1:0:0')!;
      expect(after.classList.contains('sheet-note--wrong')).toBe(false);
      act(() => {
        window.dispatchEvent(new Event('resize'));
        vi.advanceTimersByTime(400);
      });
      expect(after.classList.contains('sheet-note--wrong')).toBe(true);
      const shown = marks(getByTestId('badges'));
      expect(shown).toHaveLength(1);
      expect([shown[0].dataset.key, shown[0].style.left, shown[0].style.top]).toEqual(['1:0', '105px', '8px']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('nothing without a drawing', () => {
    const { getByTestId } = render(<Harness renderer={null} />);
    act(() => usePracticeStore.setState({ noteKeys: KEYS, results: { '0:0:0': row('0:0:0', 'wrong') } }));
    expect(getByTestId('badges').children).toHaveLength(0);
  });
});

describe('app/sheet red-sea rule and chips (DESIGN.md: no red sea)', () => {
  it('redSeaBars: more than 40% of a bar wrong, missed or an octave off', () => {
    const p = (states: Record<string, NoteState>) => ({
      noteKeys: KEYS,
      live: null,
      results: Object.fromEntries(Object.entries(states).map(([k, s]) => [k, row(k, s)])),
    });
    expect([...redSeaBars(p({ '1:0:0': 'wrong', '1:1:0': 'missed' }))]).toEqual([1]); // 2 of 4
    expect([...redSeaBars(p({ '0:0:0': 'wrong', '0:1:0': 'octave' }))]).toEqual([]); // 2 of 6
    expect([...redSeaBars(p({ '0:0:0': 'wrong', '0:1:0': 'octave', '0:2:0': 'wrong' }))]).toEqual([0]); // 3 of 6
    expect([...redSeaBars(p({ '1:0:0': 'offpitch', '1:1:0': 'offpitch', '1:2:0': 'wrong' }))]).toEqual([]); // phô is not wrong
    // The live attempt is not a result yet: one slip mid-bar never brings the chip.
    const live = { ...p({ '1:0:0': 'wrong' }), live: { noteKey: '1:1:0', evaluation: { state: 'wrong' as const } } };
    expect([...redSeaBars(live)]).toEqual([]);
  });

  it('a red-sea bar shows one "Thử chậm hơn?" chip over the bar and no marks or captions; other bars keep theirs', () => {
    const { renderer } = fakeRenderer();
    const { getByTestId } = render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        runId: 'run-1',
        noteKeys: KEYS,
        results: { '0:0:0': row('0:0:0', 'correct'), '1:0:0': row('1:0:0', 'wrong'), '1:1:0': row('1:1:0', 'wrong'), '1:2:0': row('1:2:0', 'correct') },
      }),
    );
    const layer = getByTestId('badges');
    expect(marks(layer).map((m) => m.dataset.key)).toEqual(['0:0']);
    expect(captions(layer).map((c) => c.dataset.key)).toEqual(['0:0']);
    // Not even the noteheads are toned: the chip says it all.
    expect(renderer.elementFor('1:0:0')!.classList.contains('sheet-note--wrong')).toBe(false);
    expect(renderer.elementFor('1:0:0')!.hasAttribute('data-feedback')).toBe(false);
    expect(renderer.labelsFor('1:0:0')[0].getAttribute('class')).toBeNull();
    // One chip, centred over bar 2 at the marks' height.
    expect(feedback!.chips).toEqual([{ bar: '1:0', measureIndex: 1, measureLabel: '2', left: 150, top: 8 }]);

    // Taken: gone for the rest of the run, and the bar shows its own marks again; a new run brings the chip back.
    act(() => feedback!.dismissChip(1));
    expect(feedback!.chips).toEqual([]);
    expect(marks(layer).map((m) => m.dataset.key)).toEqual(['0:0', '1:0', '1:1', '1:2']);
    expect(renderer.elementFor('1:0:0')!.classList.contains('sheet-note--wrong')).toBe(true);
    act(() => usePracticeStore.setState({ results: { ...usePracticeStore.getState().results, '1:3:0': row('1:3:0', 'wrong') } }));
    expect(feedback!.chips).toEqual([]);
    act(() => usePracticeStore.setState({ runId: 'run-2' }));
    expect(feedback!.chips).toHaveLength(1);
  });

  it("places the scoring's chips the same way, without doubling a red-sea bar", () => {
    const { renderer } = fakeRenderer();
    render(<Harness renderer={renderer} />);
    act(() =>
      usePracticeStore.setState({
        noteKeys: KEYS,
        results: { '1:0:0': row('1:0:0', 'wrong'), '1:1:0': row('1:1:0', 'wrong') },
        chips: [{ bar: '1:0', measureIndex: 1, measureLabel: '2' }],
      }),
    );
    expect(feedback!.chips).toEqual([{ bar: '1:0', measureIndex: 1, measureLabel: '2', left: 150, top: 8 }]);
    act(() => usePracticeStore.setState({ results: {}, chips: [] }));
    expect(feedback!.chips).toEqual([]);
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
