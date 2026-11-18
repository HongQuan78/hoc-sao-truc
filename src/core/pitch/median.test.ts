import { describe, expect, it } from 'vitest';
import type { PitchFrame } from './frame';
import { createMedianFilter } from './median';
import { midiToHz } from './note-math';

const voiced = (t: number, midi: number): PitchFrame => ({ t, hz: midiToHz(midi), midi, clarity: 0.95, rms: 0.1 });
const quiet = (t: number): PitchFrame => ({ t, hz: null, midi: null, clarity: 0, rms: 0.001 });

describe('median filter', () => {
  it('returns null while filling, then the centre frame (delay 2)', () => {
    const m = createMedianFilter(5);
    expect(m.push(voiced(0, 69))).toBeNull();
    expect(m.push(voiced(1, 69))).toBeNull();
    expect(m.push(voiced(2, 69))?.t).toBe(0);
    expect(m.push(voiced(3, 69))?.t).toBe(1);
  });

  it('removes a momentary octave jump', () => {
    const m = createMedianFilter(5);
    const out = [69, 69, 81, 69, 69, 69, 69].map((n, i) => m.push(voiced(i, n))).filter(Boolean) as PitchFrame[];
    expect(out.map((f) => f.midi)).toEqual([69, 69, 69, 69, 69]);
    expect(out[2].t).toBe(2);
    expect(out[2].hz).toBeCloseTo(440, 6);
  });

  it('never voices a frame that was gated, and never averages across an octave', () => {
    const m = createMedianFilter(5);
    const seq = [quiet(0), quiet(1), voiced(2, 69), quiet(3), voiced(4, 81), quiet(5), quiet(6)];
    const out = seq.map((f) => m.push(f)).filter(Boolean) as PitchFrame[];
    expect(out.map((f) => f.midi)).toEqual([null, null, 69, null, 81]);
  });

  it('rejects an even size', () => {
    expect(() => createMedianFilter(4)).toThrow(RangeError);
  });
});
