/** Pitch ↔ note maths (pitch-and-scoring.md §6). Pure (AD-1). */

export const DEFAULT_A4_HZ = 440;

/** Fractional MIDI note number: n = 69 + 12·log2(f / a4). */
export function hzToMidi(hz: number, a4Hz: number = DEFAULT_A4_HZ): number {
  return 69 + 12 * Math.log2(hz / a4Hz);
}

/** Inverse of `hzToMidi`. */
export function midiToHz(midi: number, a4Hz: number = DEFAULT_A4_HZ): number {
  return a4Hz * 2 ** ((midi - 69) / 12);
}

/** Deviation from the nearest semitone: cents = 100·(n − round(n)), in [−50, 50) (Math.round sends x.5 up, so +50 reads as −50 of the next note). */
export function centsOf(midi: number): number {
  return 100 * (midi - Math.round(midi));
}

/** Pitch class (0 = C … 11 = B) and scientific octave (60 → C4) of the nearest note. */
export function notePartsOf(midi: number): { pitchClass: number; octave: number } {
  const n = Math.round(midi);
  const pitchClass = ((n % 12) + 12) % 12;
  return { pitchClass, octave: Math.floor(n / 12) - 1 };
}
