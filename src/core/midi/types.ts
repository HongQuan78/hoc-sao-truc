import type { TimeSignature } from '../schemas';

/** One decoded MIDI note, in file ticks. */
export type MidiNote = { midi: number; ticks: number; durationTicks: number };

export type MidiTrack = {
  /** Position in the file (0-based), the stable id of a track pick. */
  index: number;
  name: string;
  /** General MIDI instrument name ('' when unknown). */
  instrument: string;
  /** 0-based MIDI channel; 9 is the drum channel. */
  channel: number;
  percussion: boolean;
  notes: MidiNote[];
};

/** A decoded Standard MIDI File, independent of the decoding library. */
export type MidiSong = {
  name: string;
  /** Ticks per quarter note. */
  ppq: number;
  tracks: MidiTrack[];
  /** First tempo event, quarter-note BPM, or null. */
  tempoBpm: number | null;
  /** First time-signature event, or null. */
  timeSignature: TimeSignature | null;
  /** First key-signature event as a circle-of-fifths position, or null. */
  keyFifths: number | null;
};

/** Quantise grids offered at the quantise step. */
export type Grid = 'eighth' | 'sixteenth' | 'eighthTriplet';

export const GRIDS: readonly Grid[] = ['eighth', 'sixteenth', 'eighthTriplet'];

/** Grid steps per quarter note. */
export const STEPS_PER_QUARTER: Record<Grid, number> = { eighth: 2, sixteenth: 4, eighthTriplet: 3 };

/** A note on the grid: `start` and `duration` count grid steps from tick 0. */
export type QuantisedNote = { midi: number; start: number; duration: number };
