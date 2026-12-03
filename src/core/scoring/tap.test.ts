import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING_CONFIG } from './config';
import { evaluateTap, summariseTaps, TAP_REFERENCE_BPM, tapTempoPct } from './tap';

const onsets = [1, 2, 3, 4];

describe('evaluateTap (AD-6)', () => {
  it('grades early / on time / late against the window', () => {
    const taken = [false, false, false, false];
    expect(evaluateTap(1.05, onsets, taken, 100)).toEqual({ timing: 'ontime', index: 0, onsetMs: 50 });
    expect(evaluateTap(1.9, onsets, taken, 100)).toEqual({ timing: 'ontime', index: 1, onsetMs: -100 });
    expect(evaluateTap(2.85, onsets, taken, 100)).toEqual({ timing: 'early', index: 2, onsetMs: -150 });
    expect(evaluateTap(4.2, onsets, taken, 100)).toEqual({ timing: 'late', index: 3, onsetMs: 200 });
  });

  it('matches the nearest onset not yet taken, and ignores stray taps', () => {
    expect(evaluateTap(1.75, onsets, [true, false, false, false], 100)).toMatchObject({ index: 1, timing: 'early', onsetMs: -250 });
    expect(evaluateTap(1.5, [1, 3], [true, false], 100)).toBeNull(); // 1.5 s from the free onset
    expect(evaluateTap(9, onsets, [true, true, true, true], 100)).toBeNull();
  });

  it('relaxes the window at slow tempi (±100 ms at the 100% reference)', () => {
    expect(TAP_REFERENCE_BPM).toBe(100);
    expect(DEFAULT_SCORING_CONFIG.onTimeMs(tapTempoPct(100))).toBe(100);
    expect(DEFAULT_SCORING_CONFIG.onTimeMs(tapTempoPct(120))).toBe(100);
    expect(DEFAULT_SCORING_CONFIG.onTimeMs(tapTempoPct(50))).toBe(200);
  });

  it('summarises on-time taps over every expected onset', () => {
    const s = summariseTaps(
      [
        { timing: 'ontime', index: 0, onsetMs: 0 },
        { timing: 'late', index: 1, onsetMs: 150 },
        null,
      ],
      4,
    );
    expect(s).toEqual({ onTime: 1, total: 4, early: 0, late: 1, missed: 2 });
  });
});
