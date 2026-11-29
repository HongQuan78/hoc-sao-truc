import { STEPS_PER_QUARTER, type Grid, type MidiNote, type QuantisedNote } from './types';

/** An onset further than this share of a grid step from the grid counts as off-grid. */
export const OFF_GRID_DISTANCE = 1 / 3;
/** More than this share of off-grid onsets means live-played timing (warning, save still allowed). */
export const OFF_GRID_WARN_RATIO = 0.25;

export const stepTicks = (ppq: number, grid: Grid): number => ppq / STEPS_PER_QUARTER[grid];

/** Distance of a tick position from the nearest grid point, in steps (0..0.5). */
function stepDistance(ticks: number, step: number): number {
  const x = ticks / step;
  return Math.abs(x - Math.round(x));
}

/** Share (0..1) of onsets more than ⅓ step away from `grid`. 0 for no notes. */
export function offGridRatio(notes: readonly MidiNote[], ppq: number, grid: Grid): number {
  if (notes.length === 0) return 0;
  const step = stepTicks(ppq, grid);
  // Exactly ⅓ step (a triplet on a straight grid) is not off-grid; the epsilon absorbs float noise.
  return notes.filter((n) => stepDistance(n.ticks, step) > OFF_GRID_DISTANCE + 1e-6).length / notes.length;
}

/** Live-played timing: more than 25% of onsets are more than ⅓ step off the chosen grid. */
export function isOffGrid(notes: readonly MidiNote[], ppq: number, grid: Grid): boolean {
  return offGridRatio(notes, ppq, grid) > OFF_GRID_WARN_RATIO;
}

export type Quantised = {
  notes: QuantisedNote[];
  /** Notes whose onset moved by at least half a tick. */
  moved: number;
  /** Per input note (same order): did its onset move? */
  movedFlags: boolean[];
};

/** Snaps onsets and ends to the grid; every duration is at least one step. Order is kept. */
export function quantise(notes: readonly MidiNote[], ppq: number, grid: Grid): Quantised {
  const step = stepTicks(ppq, grid);
  const movedFlags: boolean[] = [];
  const out = notes.map((n) => {
    const start = Math.max(0, Math.round(n.ticks / step));
    const end = Math.round((n.ticks + n.durationTicks) / step);
    movedFlags.push(Math.abs(n.ticks - start * step) >= 0.5);
    return { midi: n.midi, start, duration: Math.max(1, end - start) };
  });
  return { notes: out, moved: movedFlags.filter(Boolean).length, movedFlags };
}
