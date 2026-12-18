import { describe, expect, it } from 'vitest';
import type { ExpectedNote, NoteResult, NoteState, PracticeSession } from '../schemas';
import { mostMissedBars, runMetrics, sameSection, verdictOf } from './metrics';

/** `count` quarter notes, four to a bar, all pass 0 unless `pass` is given per bar. */
function notesOf(count: number, pass: (bar: number) => number = () => 0, perBar = 4): ExpectedNote[] {
  return Array.from({ length: count }, (_, i) => {
    const bar = Math.floor(i / perBar);
    const measureIndex = bar;
    const beatInMeasure = i % perBar;
    const passIndex = pass(bar);
    return {
      scoreId: 's',
      transpose: 0,
      revision: 1,
      parserVersion: 1,
      noteKey: `${measureIndex}:${beatInMeasure}:${passIndex}`,
      measureIndex,
      measureLabel: String(measureIndex + 1),
      beatInMeasure,
      startBeat: i,
      durationBeat: 1,
      passIndex,
      midi: 74,
    };
  });
}

function rowsOf(notes: ExpectedNote[], states: NoteState[], cents: (i: number) => number | null = () => 0): NoteResult[] {
  return notes.map((n, i) => ({
    sessionId: 'r',
    noteKey: n.noteKey,
    measureIndex: n.measureIndex,
    expectedMidi: n.midi,
    measuredMidi: states[i] === 'missed' ? null : 74,
    centsFromTarget: cents(i),
    state: states[i],
    onsetMs: null,
  }));
}

/** Bars with the given note counts, in play order. */
function barsOf(sizes: number[]): ExpectedNote[] {
  let i = 0;
  return sizes.flatMap((size, measureIndex) =>
    Array.from({ length: size }, (_, beatInMeasure): ExpectedNote => ({
      scoreId: 's',
      transpose: 0,
      revision: 1,
      parserVersion: 1,
      noteKey: `${measureIndex}:${beatInMeasure}:0`,
      measureIndex,
      measureLabel: String(measureIndex + 1),
      beatInMeasure,
      startBeat: i++,
      durationBeat: 1,
      passIndex: 0,
      midi: 74,
    })),
  );
}

describe('runMetrics', () => {
  it('first finish: 17 correct, 2 offpitch, 4 wrong, 1 octave of 24 → 79%', () => {
    const notes = notesOf(24);
    const states: NoteState[] = [
      ...Array<NoteState>(17).fill('correct'),
      'offpitch',
      'offpitch',
      'wrong',
      'wrong',
      'wrong',
      'wrong',
      'octave',
    ];
    // correct notes ±4c, offpitch 20c / −16c; wrong / octave cents are ignored.
    const cents = (i: number) => (i < 17 ? (i % 2 ? 4 : -4) : i === 17 ? 20 : i === 18 ? -16 : 90);
    const m = runMetrics(24, rowsOf(notes, states, cents));
    expect(Math.round(m.pctCorrect)).toBe(79);
    expect(m.pctCorrect).toBeCloseTo((19 / 24) * 100);
    expect(m.meanCents).toBeCloseTo((17 * 4 + 20 + 16) / 19);
    expect(m.pctOnTime).toBeNull();
    expect(m.counts).toEqual({ correct: 17, offpitch: 2, wrong: 4, missed: 0, octave: 1 });
  });

  it('no right notes: mean cents is null; no notes: 0%', () => {
    const notes = notesOf(2);
    expect(runMetrics(2, rowsOf(notes, ['wrong', 'missed'])).meanCents).toBeNull();
    expect(runMetrics(0, []).pctCorrect).toBe(0);
  });
});

describe('mostMissedBars', () => {
  it('ranks by misses, then miss share, then play order; top 3 with ≥ 1 miss', () => {
    // Bar 1 (index 1) has 2 notes, so one miss there is a bigger share than one miss in a bar of 4.
    const notes = barsOf([4, 2, 4, 4, 4]);
    // bar0: 1 miss of 4; bar1: 1 of 2; bar2: 2 of 4 (wrong + octave); bar3: 1 of 4; bar4: 0
    const states: NoteState[] = ['wrong', 'correct', 'correct', 'correct', 'missed', 'correct', 'wrong', 'octave', 'correct', 'correct', 'correct', 'offpitch', 'wrong', 'correct', 'correct', 'correct', 'correct', 'correct'];
    const bars = mostMissedBars(notes, rowsOf(notes, states));
    expect(bars.map((b) => [b.measureLabel, b.misses])).toEqual([
      ['3', 2],
      ['2', 1],
      ['1', 1],
    ]);
    expect(bars[0]).toMatchObject({ bar: '2:0', measureIndex: 2, passIndex: 0, firstNoteKey: '2:0:0', notes: 4 });
  });

  it('groups by unrolled bar: the same measure on its second pass is a separate bar', () => {
    const first = notesOf(4);
    const second = notesOf(4, () => 1).map((n) => ({ ...n, startBeat: n.startBeat + 4 }));
    const notes = [...first, ...second];
    const bars = mostMissedBars(notes, rowsOf(notes, ['correct', 'correct', 'correct', 'correct', 'wrong', 'correct', 'correct', 'correct']));
    expect(bars).toEqual([{ bar: '0:1', measureIndex: 0, passIndex: 1, measureLabel: '1', firstNoteKey: '0:0:1', misses: 1, notes: 4 }]);
  });

  it('clean run: no bars', () => {
    const notes = notesOf(8);
    expect(mostMissedBars(notes, rowsOf(notes, Array<NoteState>(8).fill('correct')))).toEqual([]);
  });
});

describe('verdictOf', () => {
  const s = (pctCorrect: number, extra: Partial<PracticeSession> = {}) => ({ scoreId: 'a', mode: 'wait' as const, abSection: null, pctCorrect, ...extra });

  it('first run → first', () => {
    expect(verdictOf(79, { scoreId: 'a', mode: 'wait', abSection: null }, [])).toEqual({ kind: 'first' });
  });

  it('personal best: strictly above the earlier best of the same section', () => {
    const run = { scoreId: 'a', mode: 'wait' as const, abSection: null };
    expect(verdictOf(91, run, [s(72), s(60)])).toEqual({ kind: 'best', previousBest: 72 });
    expect(verdictOf(72, run, [s(72)])).toEqual({ kind: 'other', previousBest: 72 });
  });

  it('compares whole percents as displayed: 79.17% vs 79.0% is not a new best', () => {
    const run = { scoreId: 'a', mode: 'wait' as const, abSection: null };
    expect(verdictOf((19 / 24) * 100, run, [s(79)])).toEqual({ kind: 'other', previousBest: 79 });
    expect(verdictOf(80.4, run, [s(79.4)])).toEqual({ kind: 'best', previousBest: 79.4 });
  });

  it('other section, score or mode is not compared', () => {
    const run = { scoreId: 'a', mode: 'wait' as const, abSection: null };
    const earlier = [s(95, { abSection: { fromMeasure: 2, toMeasure: 3 } }), s(99, { scoreId: 'b' }), s(99, { mode: 'tempo' })];
    expect(verdictOf(80, run, earlier)).toEqual({ kind: 'first' });
    expect(verdictOf(96, { ...run, abSection: { fromMeasure: 2, toMeasure: 3 } }, earlier)).toEqual({ kind: 'best', previousBest: 95 });
  });

  it('sameSection', () => {
    expect(sameSection(null, null)).toBe(true);
    expect(sameSection(null, { fromMeasure: 0, toMeasure: 0 })).toBe(false);
    expect(sameSection({ fromMeasure: 1, toMeasure: 2 }, { fromMeasure: 1, toMeasure: 2 })).toBe(true);
  });
});
