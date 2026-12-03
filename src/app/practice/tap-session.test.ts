import { describe, expect, it } from 'vitest';
import { countInSeconds, createTapSession, onsetTimes, tapWindowMs } from './tap-session';

const pattern = { bpm: 60, beatsPerBar: 2, bars: 2, onsets: [0, 1, 2, 3] };

describe('createTapSession (AD-14)', () => {
  it('places onsets after a one-bar count-in on the pattern tempo', () => {
    expect(countInSeconds(pattern)).toBe(2);
    expect(onsetTimes(pattern, 10)).toEqual([10, 11, 12, 13]);
    expect(tapWindowMs(60)).toBeCloseTo(166.67, 1);
  });

  it('grades taps and applies the tap offset through align()', () => {
    let now = 0;
    const s = createTapSession({ pattern, t0: 10, now: () => now, tapOffsetMs: 80 });
    now = 10.08; // heard late by the offset: on time
    expect(s.tap()).toMatchObject({ timing: 'ontime', index: 0, onsetMs: 0 });
    expect(s.tap(11.38)).toMatchObject({ timing: 'late', index: 1, onsetMs: 300 });
    expect(s.tap(11.6)).toMatchObject({ timing: 'early', index: 2, onsetMs: -480 });
    expect(s.tap(25)).toBeNull(); // stray
    expect(s.evaluations).toHaveLength(3);
    // The run ends 3 windows (500 ms) after the last onset, on the aligned clock.
    now = 13.5;
    expect(s.finished()).toBe(false);
    now = 13.55; // past the raw end (13.5 s), but the aligned clock (13.47 s) is not
    expect(s.finished()).toBe(false);
    now = 13.6;
    expect(s.finished()).toBe(true);
    expect(s.summary()).toEqual({ onTime: 1, total: 4, early: 1, late: 1, missed: 1 });
  });

  it('still counts a late tap on the last onset until the stray limit', () => {
    let now = 0;
    const s = createTapSession({ pattern, t0: 10, now: () => now, tapOffsetMs: 0 });
    now = 13.4; // 400 ms after the last onset: past one window, within three
    expect(s.finished()).toBe(false);
    expect(s.tap()).toMatchObject({ timing: 'late', index: 3 });
    expect(s.summary().late).toBe(1);
  });
});
