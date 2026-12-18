import { describe, expect, it } from 'vitest';
import type { PitchFrame } from '../pitch';
import type { ExpectedNote } from '../schemas';
import { DEFAULT_SCORING_CONFIG } from './config';
import {
  CHIP_MIN_MISSES,
  dismissChip,
  discardRun,
  guardAfter,
  passGuard,
  recordAttempt,
  resolveNote,
  runRows,
  shownChips,
  startWaitRun,
  startWaitTracker,
  waitFrame,
  type WaitTracker,
} from './wait-run';

const HOP_S = 512 / 48000;

/** Notes `midis[i]` as quarters, four to a bar, starting at bar `firstBar`. */
function notesOf(midis: number[], firstBar = 0): ExpectedNote[] {
  return midis.map((midi, i) => {
    const measureIndex = firstBar + Math.floor(i / 4);
    const beatInMeasure = i % 4;
    return {
      scoreId: 's',
      transpose: 0,
      revision: 1,
      parserVersion: 1,
      noteKey: `${measureIndex}:${beatInMeasure}:0`,
      measureIndex,
      measureLabel: String(measureIndex + 1),
      beatInMeasure,
      startBeat: measureIndex * 4 + beatInMeasure,
      durationBeat: 1,
      passIndex: 0,
      midi,
    };
  });
}

const voiced = (t: number, midi: number): PitchFrame => ({ t, hz: 1, midi, clarity: 0.97, rms: 0.1 });
const quiet = (t: number): PitchFrame => ({ t, hz: null, midi: null, clarity: 0.2, rms: 0.001 });

/** A small fake player: frames on a running clock, fed through `waitFrame`. */
function player(notes: ExpectedNote[]) {
  let tracker: WaitTracker = startWaitTracker('run-1', notes);
  let t = 0;
  let advances = 0;
  const feed = (f: PitchFrame) => {
    const step = waitFrame(tracker, f, { config: DEFAULT_SCORING_CONFIG, gateRms: 0.01 });
    tracker = step.tracker;
    if (step.advanced) advances++;
  };
  return {
    hold(midi: number, ms: number) {
      const end = t + ms / 1000;
      for (; t <= end + 1e-9; t += HOP_S) feed(voiced(t, midi));
    },
    rest(ms: number) {
      const end = t + ms / 1000;
      for (; t <= end + 1e-9; t += HOP_S) feed(quiet(t));
    },
    get run() {
      return tracker.run;
    },
    get advances() {
      return advances;
    },
  };
}

const G5 = 79;
const A5 = 81;

describe('Wait run — I/O matrix (story 8)', () => {
  it('Right note: G5 at +4c for 300 ms → correct ✓, cursor advances', () => {
    const p = player(notesOf([G5, A5]));
    p.hold(G5 + 0.04, 310);
    expect(p.advances).toBe(1);
    expect(p.run.index).toBe(1);
    expect(p.run.results['0:0:0']).toMatchObject({ state: 'correct', centsFromTarget: 4, expectedMidi: G5, onsetMs: null, sessionId: 'run-1' });
  });

  it('Phô: G5 at +18c → offpitch, advances', () => {
    const p = player(notesOf([G5, A5]));
    p.hold(G5 + 0.18, 310);
    expect(p.run.index).toBe(1);
    expect(p.run.results['0:0:0']).toMatchObject({ state: 'offpitch', centsFromTarget: 18 });
  });

  it('Overblown: G6 for 300 ms shows ↑8 live and is recorded; G5 then advances and the note keeps the octave row', () => {
    const p = player(notesOf([G5, A5]));
    p.hold(G5 + 12 + 0.05, 320);
    expect(p.run.index).toBe(0);
    expect(p.run.live).toEqual({ noteKey: '0:0:0', evaluation: { state: 'octave', octaveDir: 1, cents: 5 } });
    expect(p.run.results['0:0:0']).toMatchObject({ state: 'octave', centsFromTarget: 5 });
    p.rest(200);
    p.hold(G5, 320);
    expect(p.run.index).toBe(1);
    expect(p.run.live).toBeNull();
    expect(p.run.results['0:0:0'].state).toBe('octave');
    expect(p.run.results['0:0:0'].measuredMidi).toBeCloseTo(91.05, 9);
    expect(Object.values(p.run.results).filter((r) => r.state === 'wrong')).toHaveLength(0);
  });

  it('Wrong then right: A5, then G5 → wrong ✕ recorded, advances on G5, note stays wrong', () => {
    const p = player(notesOf([G5, A5]));
    p.hold(A5, 320);
    expect(p.run.live?.evaluation.state).toBe('wrong');
    p.hold(G5, 320); // sliding straight to the right note
    expect(p.run.index).toBe(1);
    expect(p.run.results['0:0:0'].state).toBe('wrong');
  });

  it('Repeated note: one unbroken G5 clears the first quarter only; a re-attack clears the second', () => {
    const p = player(notesOf([G5, G5, A5]));
    p.hold(G5, 1500);
    expect(p.run.index).toBe(1);
    expect(p.run.results['0:1:0']).toBeUndefined();
    p.rest(160); // a silent gap ≥ HOLD_GAP_MS
    p.hold(G5, 320);
    expect(p.run.index).toBe(2);
    expect(p.run.results['0:1:0'].state).toBe('correct');
  });

  it('Repeated note: a short tongued gap (< 150 ms) is not a re-attack', () => {
    const p = player(notesOf([G5, G5]));
    p.hold(G5, 320);
    p.rest(80);
    p.hold(G5, 500);
    expect(p.run.index).toBe(1);
  });

  it('the tail of the previous note never counts as a wrong attempt on the next note', () => {
    const p = player(notesOf([G5, A5]));
    p.hold(G5, 1200);
    expect(p.run.index).toBe(1);
    expect(p.run.results['0:1:0']).toBeUndefined();
    p.hold(A5, 320);
    expect(p.run.results['0:1:0'].state).toBe('correct');
  });

  it('Short blips: a wrong note for 120 ms records nothing', () => {
    const p = player(notesOf([G5]));
    p.hold(A5, 120);
    p.rest(300);
    expect(p.run.results).toEqual({});
    expect(p.run.live).toBeNull();
  });

  it('Loop A=bar 2, B=bar 3: the last note of bar 3 right finishes the run; a new run starts clean', () => {
    const loopNotes = notesOf([72, 74, 76, 77, 79, 81, 83, 84], 1);
    const p = player(loopNotes);
    p.hold(73, 320); // wrong on the first note, recorded
    for (const n of loopNotes) {
      p.rest(200);
      p.hold(n.midi, 320);
    }
    expect(p.run.status).toBe('finished');
    expect(runRows(p.run)).toHaveLength(8);
    const next = startWaitRun('run-2', loopNotes);
    expect(next.results).toEqual({});
    expect(next.index).toBe(0);
  });
});

describe('Wait run — rules', () => {
  const held = (state: 'wrong' | 'octave' | 'correct', midi = 81) => ({ evaluation: { state, cents: 0 }, note: midi, midi });

  it('first attempt wins; later attempts only update the live state', () => {
    let run = startWaitRun('r', notesOf([G5]));
    run = recordAttempt(run, held('wrong', 81));
    run = recordAttempt(run, { evaluation: { state: 'octave', octaveDir: 1, cents: 2 }, note: 91, midi: 91.02 });
    expect(run.results['0:0:0'].state).toBe('wrong');
    expect(run.live?.evaluation.state).toBe('octave');
    expect(run.barMisses['0:0']).toBe(1);
  });

  it('the chip shows once a bar has ≥ 2 first-attempt misses that are at least half its notes; once per run', () => {
    // Bar 0 has four notes: two misses = half → chip.
    let run = startWaitRun('r', notesOf([60, 62, 64, 65, 67]));
    run = recordAttempt(run, held('wrong', 61));
    expect(shownChips(run)).toEqual([]);
    run = recordAttempt(run, held('octave', 72)); // same note again: not a new first attempt
    expect(run.barMisses['0:0']).toBe(1);
    run = resolveNote(run, held('correct', 60));
    run = recordAttempt(run, held('octave', 74));
    expect(CHIP_MIN_MISSES).toBe(2);
    expect(shownChips(run)).toEqual(['0:0']);
    run = dismissChip(run, '0:0');
    expect(shownChips(run)).toEqual([]);
    run = resolveNote(run, held('correct', 62));
    run = recordAttempt(run, held('wrong', 63));
    expect(run.barMisses['0:0']).toBe(3);
    expect(run.chips['0:0']).toBe('dismissed');
  });

  it('a long bar needs half its notes missed: 2 of 6 is not enough', () => {
    const notes = notesOf([60, 62, 64, 65]).concat(notesOf([67, 69], 0).map((n, i) => ({ ...n, noteKey: `0:${4 + i}:0`, beatInMeasure: 4 + i })));
    let run = startWaitRun('r', notes);
    run = recordAttempt(run, held('wrong', 61));
    run = resolveNote(run, held('correct', 60));
    run = recordAttempt(run, held('wrong', 63));
    expect(run.barNotes['0:0']).toBe(6);
    expect(shownChips(run)).toEqual([]);
  });

  it('a discarded run keeps its rows but is marked discarded; a finished one stays finished', () => {
    let run = startWaitRun('r', notesOf([G5]));
    run = recordAttempt(run, held('wrong'));
    expect(discardRun(run).status).toBe('discarded');
    expect(discardRun(run).results['0:0:0']).toBeDefined();
    run = resolveNote(run, held('correct', G5));
    expect(run.status).toBe('finished');
    expect(discardRun(run).status).toBe('finished');
  });

  it('the re-attack guard releases on a ≥ 150 ms silence or a pitch change, not on the same tone', () => {
    const g = guardAfter(79, 1);
    expect(passGuard(g, voiced(1.01, 79.1))).toEqual({ note: 79, lastOnT: 1.01 });
    expect(passGuard(g, quiet(1.1))).toBe(g);
    expect(passGuard(g, quiet(1.16))).toBeNull();
    expect(passGuard(g, voiced(1.02, 81))).toBeNull();
    expect(passGuard(g, voiced(1.2, 79))).toBeNull(); // no frames for 200 ms
  });
});
