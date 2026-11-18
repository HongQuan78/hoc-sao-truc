import { describe, expect, it } from 'vitest';
import { centsOf, hzToMidi, midiToHz, notePartsOf } from './note-math';

describe('note maths', () => {
  it('n = 69 + 12·log2(f / a4)', () => {
    expect(hzToMidi(440)).toBe(69);
    expect(hzToMidi(261.6255653005986)).toBeCloseTo(60, 9);
    expect(hzToMidi(880, 440)).toBe(81);
    expect(hzToMidi(442, 442)).toBe(69);
    expect(hzToMidi(440, 442)).toBeCloseTo(69 + 12 * Math.log2(440 / 442), 12);
  });

  it('midiToHz inverts hzToMidi for any A4', () => {
    for (const a4 of [438, 440, 445]) {
      for (const n of [60, 67.3, 96]) expect(hzToMidi(midiToHz(n, a4), a4)).toBeCloseTo(n, 9);
    }
  });

  it('cents = 100·(n − round(n))', () => {
    expect(centsOf(69)).toBe(0);
    expect(centsOf(69.12)).toBeCloseTo(12, 9);
    expect(centsOf(68.75)).toBeCloseTo(-25, 9);
    // x.5 rounds up: the range is [−50, 50).
    expect(centsOf(69.5)).toBe(-50);
    expect(centsOf(68.5)).toBe(-50);
    expect(centsOf(69.4999)).toBeCloseTo(49.99, 9);
  });

  it('splits the nearest note into pitch class and octave', () => {
    expect(notePartsOf(60)).toEqual({ pitchClass: 0, octave: 4 });
    expect(notePartsOf(69.4)).toEqual({ pitchClass: 9, octave: 4 });
    expect(notePartsOf(71.6)).toEqual({ pitchClass: 0, octave: 5 });
  });
});
