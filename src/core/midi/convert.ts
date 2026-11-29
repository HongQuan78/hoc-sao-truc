/**
 * Track pick and melody reduction (CAP-4): which tracks can be the melody,
 * and how a track becomes one monophonic, quantised line.
 */
import { DEFAULT_TEMPO_BPM, DEFAULT_TIME_SIGNATURE } from '../musicxml';
import type { TimeSignature } from '../schemas';
import { guessKeyFifths } from './key';
import { isOffGrid, offGridRatio, quantise } from './quantise';
import type { Grid, MidiSong, MidiTrack, QuantisedNote } from './types';

/** What the track step shows for one candidate. */
export type MelodyCandidate = {
  trackIndex: number;
  name: string;
  instrument: string;
  noteCount: number;
  lowestMidi: number;
  highestMidi: number;
  averageMidi: number;
};

const isMelodic = (t: MidiTrack): boolean => !t.percussion && t.channel !== 9 && t.notes.length > 0;

/** Melodic tracks (drums and empty tracks hidden), in file order. Empty: the file has no melody. */
export function meloCandidates(song: MidiSong): MelodyCandidate[] {
  return song.tracks.filter(isMelodic).map((t) => {
    let low = Infinity;
    let high = -Infinity;
    let sum = 0;
    for (const n of t.notes) {
      low = Math.min(low, n.midi);
      high = Math.max(high, n.midi);
      sum += n.midi;
    }
    return {
      trackIndex: t.index,
      name: t.name.trim(),
      instrument: t.instrument,
      noteCount: t.notes.length,
      lowestMidi: low,
      highestMidi: high,
      averageMidi: sum / t.notes.length,
    };
  });
}

/** The candidate preselected at the track step: the highest average pitch (first on a tie). */
export function preferredCandidate(candidates: readonly MelodyCandidate[]): MelodyCandidate | null {
  let best: MelodyCandidate | null = null;
  for (const c of candidates) if (!best || c.averageMidi > best.averageMidi) best = c;
  return best;
}

/**
 * One voice: of notes starting together only the top note is kept, and a note
 * still sounding when the next one starts is cut there. Units are the caller's.
 */
export function monophonic<T extends { midi: number; start: number; duration: number }>(notes: readonly T[]): T[] {
  const sorted = [...notes].filter((n) => n.duration > 0).sort((a, b) => a.start - b.start || b.midi - a.midi);
  const out: T[] = [];
  for (const n of sorted) {
    const prev = out[out.length - 1];
    if (prev && prev.start === n.start) continue; // lower note of a chord
    if (prev && prev.start + prev.duration > n.start) out[out.length - 1] = { ...prev, duration: n.start - prev.start };
    out.push({ ...n });
  }
  return out;
}

export type MelodyLine = {
  notes: QuantisedNote[];
  stats: {
    /** Notes whose onset the grid moved. */
    moved: number;
    /** Share (0..1) of onsets more than ⅓ step off the chosen grid. */
    offGridRatio: number;
    /** Notes in the resulting line. */
    noteCount: number;
  };
  /** Live-played timing (>25% of onsets > ⅓ step off this grid): show the warning. */
  offGrid: boolean;
};

const trackOf = (song: MidiSong, trackIndex: number): MidiTrack | undefined => song.tracks.find((t) => t.index === trackIndex);

/** The chosen track as a quantised monophonic line, with the quantise-step stats. */
export function melodyLine(song: MidiSong, trackIndex: number, grid: Grid): MelodyLine {
  const raw = trackOf(song, trackIndex)?.notes ?? [];
  const q = quantise(raw, song.ppq, grid);
  // Count moves only for notes that survive the reduction (dropped chord tones are not shown).
  const line = monophonic(q.notes.map((n, i) => ({ ...n, moved: q.movedFlags[i] })));
  const notes = line.map(({ midi, start, duration }) => ({ midi, start, duration }));
  const ratio = offGridRatio(raw, song.ppq, grid);
  return {
    notes,
    stats: { moved: line.filter((n) => n.moved).length, offGridRatio: ratio, noteCount: notes.length },
    offGrid: isOffGrid(raw, song.ppq, grid),
  };
}

export type MidiDefaults = {
  keyFifths: number;
  keyFromFile: boolean;
  time: TimeSignature;
  timeFromFile: boolean;
  tempoBpm: number;
};

/** Key/time prefill: file meta-events first, else a key guessed from the track's pitches and 4/4. */
export function midiDefaults(song: MidiSong, trackIndex: number): MidiDefaults {
  const notes = (trackOf(song, trackIndex)?.notes ?? []).map((n) => ({ midi: n.midi, duration: n.durationTicks }));
  const fileKey = song.keyFifths;
  return {
    keyFifths: fileKey !== null ? Math.max(-7, Math.min(7, Math.round(fileKey))) : guessKeyFifths(notes),
    keyFromFile: fileKey !== null,
    time: song.timeSignature ?? DEFAULT_TIME_SIGNATURE,
    timeFromFile: song.timeSignature !== null,
    tempoBpm: song.tempoBpm !== null && song.tempoBpm > 0 ? song.tempoBpm : DEFAULT_TEMPO_BPM,
  };
}
