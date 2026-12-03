import { describe, expect, it } from 'vitest';
import type { FingeringChart, HoleState, Hints, NoteResult } from '../schemas';
import { hintFacts, hintFor, onTimeTopic } from './index';

const C: HoleState = 'closed';
const O: HoleState = 'open';
const H: HoleState = 'half';

/** The I/O matrix's example chart: E5 = closed×3 open×3, F5 = closed×2 open×4. */
const chart: FingeringChart = {
  schemaVersion: 1,
  tong: 'D',
  holes: 6,
  entries: [
    { midi: 74, holes: [C, C, C, C, C, C], register: 'base', nameKey: 'fingering.name.all' },
    { midi: 76, holes: [C, C, C, O, O, O], register: 'base', nameKey: 'fingering.name.cover' },
    { midi: 77, holes: [C, C, O, O, O, O], register: 'base', nameKey: 'fingering.name.cover' },
    { midi: 79, holes: [C, H, O, O, O, O], register: 'base', nameKey: 'fingering.name.coverHalf' },
    { midi: 88, holes: [C, C, C, O, O, O], register: 'high', nameKey: 'fingering.name.cover' },
  ],
};

const result = (patch: Partial<NoteResult>): NoteResult => ({
  sessionId: 's',
  noteKey: '0:0:0',
  measureIndex: 0,
  expectedMidi: 76,
  measuredMidi: 76,
  centsFromTarget: 0,
  state: 'correct',
  onsetMs: null,
  ...patch,
});

describe('core/hints hintFacts (story 14)', () => {
  it('a correct note has no hint', () => {
    expect(hintFacts(result({}), chart)).toBeNull();
  });

  it('one hole off: heard F5 for E5 → holeOpened on hole 3, both fingerings', () => {
    const f = hintFacts(result({ state: 'wrong', measuredMidi: 77.1, centsFromTarget: null }), chart)!;
    expect(f).toMatchObject({ state: 'wrong', context: 'holeOpened', params: { hole: 3 }, playedMidi: 77, targetMidi: 76, differingHoles: [2] });
    expect(f.playedEntry?.midi).toBe(77);
    expect(f.targetEntry?.midi).toBe(76);
  });

  it('one hole covered too much: heard E5 for F5 → holeCovered on hole 3', () => {
    const f = hintFacts(result({ state: 'wrong', expectedMidi: 77, measuredMidi: 76 }), chart)!;
    expect(f).toMatchObject({ context: 'holeCovered', params: { hole: 3 } });
  });

  it('closed where the target is half counts as covered too much', () => {
    const f = hintFacts(result({ state: 'wrong', expectedMidi: 79, measuredMidi: 77 }), chart)!;
    expect(f).toMatchObject({ context: 'holeCovered', params: { hole: 2 }, differingHoles: [1] });
  });

  it('several holes differ → fingering', () => {
    const f = hintFacts(result({ state: 'wrong', expectedMidi: 74, measuredMidi: 77 }), chart)!;
    expect(f.context).toBe('fingering');
    expect(f.differingHoles).toEqual([2, 3, 4, 5]);
  });

  it('off range: the heard note has no chart entry → fingering, played side out of range', () => {
    const f = hintFacts(result({ state: 'wrong', measuredMidi: 60 }), chart)!;
    expect(f).toMatchObject({ context: 'fingering', playedEntry: null, playedOutOfRange: true, differingHoles: [] });
    expect(f.targetEntry?.midi).toBe(76);
  });

  it('missed: nothing heard → silent, target only', () => {
    const f = hintFacts(result({ state: 'missed', measuredMidi: null, centsFromTarget: null }), chart)!;
    expect(f).toMatchObject({ state: 'missed', context: 'silent', playedMidi: null, playedEntry: null, playedOutOfRange: false });
    expect(f.targetEntry?.midi).toBe(76);
  });

  it.each([
    [22, 'sharp'],
    [-18, 'flat'],
  ] as const)('off-pitch %ic → %s, no played diagram', (cents, context) => {
    const f = hintFacts(result({ state: 'offpitch', measuredMidi: 76 + cents / 100, centsFromTarget: cents }), chart)!;
    expect(f).toMatchObject({ state: 'offpitch', context, playedEntry: null, differingHoles: [] });
  });

  it.each([
    [88, 'over'],
    [64, 'under'],
  ] as const)('octave: heard %i → %s', (measured, context) => {
    const f = hintFacts(result({ state: 'octave', measuredMidi: measured, centsFromTarget: 3 }), chart)!;
    expect(f).toMatchObject({ state: 'octave', context });
  });

  it('octave over on the chart: same holes, nothing circled', () => {
    const f = hintFacts(result({ state: 'octave', measuredMidi: 88 }), chart)!;
    expect(f.playedEntry?.midi).toBe(88);
    expect(f.differingHoles).toEqual([]);
  });

  it('off-pitch with null cents falls back to measured − expected (75.8 for 76 → flat); 0 cents → sharp', () => {
    expect(hintFacts(result({ state: 'offpitch', measuredMidi: 75.8, centsFromTarget: null }), chart)!.context).toBe('flat');
    expect(hintFacts(result({ state: 'offpitch', measuredMidi: 76, centsFromTarget: 0 }), chart)!.context).toBe('sharp');
  });

  it('octave with nothing measured counts as over', () => {
    expect(hintFacts(result({ state: 'octave', measuredMidi: null, centsFromTarget: null }), chart)!.context).toBe('over');
  });

  it('no chart: no fingerings, contexts still derived', () => {
    const f = hintFacts(result({ state: 'wrong', measuredMidi: 77 }), null)!;
    expect(f).toMatchObject({ context: 'fingering', targetEntry: null, playedEntry: null, playedOutOfRange: false });
  });
});

const hints: Hints = {
  schemaVersion: 1,
  notes: [
    { state: 'wrong', context: 'holeOpened', tipKey: 'hint.tip.holeOpened', topic: 'staff.notes' },
    { state: 'missed', context: 'silent', tipKey: 'hint.tip.silent', topic: 'rhythm.values' },
  ],
  onTime: { belowPct: 70, topic: 'rhythm.counting' },
};

describe('core/hints hintFor / onTimeTopic', () => {
  it('finds the tip and topic for a (state, context)', () => {
    expect(hintFor({ state: 'wrong', context: 'holeOpened' }, hints)).toEqual({ tipKey: 'hint.tip.holeOpened', topic: 'staff.notes' });
    expect(hintFor({ state: 'octave', context: 'over' }, hints)).toBeNull();
  });

  it('on time: a topic only below the threshold, never for a Chờ run (null)', () => {
    expect(onTimeTopic(55, hints)).toBe('rhythm.counting');
    expect(onTimeTopic(70, hints)).toBeNull();
    expect(onTimeTopic(69.6, hints)).toBeNull(); // shown as "70%"
    expect(onTimeTopic(69.4, hints)).toBe('rhythm.counting');
    expect(onTimeTopic(null, hints)).toBeNull();
  });
});
