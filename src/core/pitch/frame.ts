import { detectPitch, type Detection } from './mcleod';
import { DEFAULT_A4_HZ, hzToMidi, midiToHz } from './note-math';

/**
 * The PitchFrame contract (AD-3). Emitted by the worklet after the gate,
 * clarity filter and median filter; consumers never reapply A4.
 */
export type PitchFrame = {
  /** AudioContext time (s) of the window centre, median delay already subtracted. */
  readonly t: number;
  readonly hz: number | null;
  /** Fractional MIDI number computed with the current a4Hz. */
  readonly midi: number | null;
  readonly clarity: number;
  readonly rms: number;
  /**
   * Debug only (latency harness): AudioContext time of the first above-gate
   * sample of the current sound, or null while quiet. Never used for scoring.
   */
  readonly debug?: { readonly onsetT: number | null };
};

export type HzRange = { readonly min: number; readonly max: number };

export type PitchConfig = {
  readonly a4Hz: number;
  readonly gateRms: number;
  /** The flute's range widened by one octave on each side (AD-3). */
  readonly acceptHz: HzRange;
};

/** Pipeline constants (pitch-and-scoring.md §2–5). */
export const WINDOW_SIZE = 2048;
export const HOP_SIZE = 512;
export const MIN_CLARITY = 0.9;
export const MEDIAN_FRAMES = 5;

/**
 * Default flute range until the fingering chart arrives (story 3): C4–C7
 * (MIDI 60–96), widened by one octave on each side → C3–C8.
 */
export const DEFAULT_FLUTE_MIDI = { low: 60, high: 96 } as const;

export function acceptRangeFor(lowMidi: number, highMidi: number, a4Hz: number = DEFAULT_A4_HZ): HzRange {
  return { min: midiToHz(lowMidi - 12, a4Hz), max: midiToHz(highMidi + 12, a4Hz) };
}

export const DEFAULT_PITCH_CONFIG: PitchConfig = {
  a4Hz: DEFAULT_A4_HZ,
  gateRms: 0.01,
  acceptHz: acceptRangeFor(DEFAULT_FLUTE_MIDI.low, DEFAULT_FLUTE_MIDI.high),
};

/**
 * Applies the gate (rms < gateRms), clarity filter (≤ 0.9) and range filter
 * (outside acceptHz) to a raw detection. Rejected frames keep rms and clarity
 * but carry `hz: null, midi: null`.
 */
export function makeFrame(det: Detection, t: number, config: PitchConfig): PitchFrame {
  const voiced =
    det.hz !== null &&
    det.rms >= config.gateRms &&
    det.clarity > MIN_CLARITY &&
    det.hz >= config.acceptHz.min &&
    det.hz <= config.acceptHz.max;
  if (!voiced || det.hz === null) return { t, hz: null, midi: null, clarity: det.clarity, rms: det.rms };
  return { t, hz: det.hz, midi: hzToMidi(det.hz, config.a4Hz), clarity: det.clarity, rms: det.rms };
}

/**
 * Detects and filters one window. The detector searches up to a quarter of
 * the sample rate, not just to `acceptHz.max`: a tone above the range must be
 * rejected as out of range, never folded down an octave into it (AD-3).
 */
export function detectFrame(buf: ArrayLike<number>, sampleRate: number, t: number, config: PitchConfig): PitchFrame {
  const maxHz = Math.max(config.acceptHz.max, sampleRate / 4);
  return makeFrame(detectPitch(buf, sampleRate, config.acceptHz.min, maxHz), t, config);
}
