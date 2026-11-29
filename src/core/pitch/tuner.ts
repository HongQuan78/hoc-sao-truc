/**
 * Pure Tuner maths (CAP-2, AD-1): zones, cents text, ribbon smoothing and the
 * 5 s pitch trail. No DOM: the feature draws what these functions return.
 */
import { DEFAULT_SCORING_CONFIG, type TuneZone } from '../scoring/config';
import type { ScoringConfigSnapshot } from '../schemas';

type Zones = ScoringConfigSnapshot['zones'];

/**
 * Cents from the nearest semitone of a fractional MIDI number (A4 is already
 * in `midi`; it is never reapplied). Rounded to 0.01c so float noise never
 * pushes an exact zone edge (e.g. +10c) over it.
 */
export function tunerCentsOf(midi: number): number {
  return Math.round(10_000 * (midi - Math.round(midi))) / 100;
}

/** `in` when |c| ≤ zones.in, `near` when ≤ zones.near, otherwise `far` (edges inclusive). */
export function tuneZoneOf(cents: number, zones: Zones = DEFAULT_SCORING_CONFIG.zones): TuneZone {
  const a = Math.abs(cents);
  return a <= zones.in ? 'in' : a <= zones.near ? 'near' : 'far';
}

const MINUS = '−';

/** Signed whole cents for display: "+18", "−40" (a real minus sign), "±0". */
export function formatCents(cents: number): string {
  const r = Math.round(cents);
  if (r === 0) return '±0';
  return r > 0 ? `+${r}` : `${MINUS}${-r}`;
}

/** The ribbon spans −50…+50c. */
export const RIBBON_RANGE_CENTS = 50;

export const clampCents = (c: number, range = RIBBON_RANGE_CENTS): number => Math.max(-range, Math.min(range, c));

/** Smoothing rates (1/s) for the ribbon marker: a steady glide, no spring or bounce (DESIGN.md). */
export const RIBBON_RATE = 11;
export const RIBBON_RATE_REDUCED_MOTION = 30;

/** Exponential approach: k = 1 − exp(−dt·rate), dt in seconds. */
export function smoothToward(current: number, target: number, dtS: number, reducedMotion = false): number {
  const rate = reducedMotion ? RIBBON_RATE_REDUCED_MOTION : RIBBON_RATE;
  const k = 1 - Math.exp(-Math.max(0, dtS) * rate);
  return current + (target - current) * k;
}

// ---- Pitch trail -------------------------------------------------------

/** One frame of the trail: AudioContext time (s) and cents, or null when unvoiced. */
export type TrailSample = { readonly t: number; readonly cents: number | null };

/** The trail shows the last 5 s; a little more is kept so the left edge never pops. */
export const TRAIL_WINDOW_S = 5;
export const TRAIL_KEEP_S = 5.2;
/** A segment breaks over a gap longer than this… */
export const TRAIL_MAX_GAP_S = 0.12;
/** …or a jump bigger than this (a new note, not a wobble). */
export const TRAIL_MAX_JUMP_CENTS = 40;

export type PitchTrail = {
  /** Appends a sample and drops those older than TRAIL_KEEP_S before it. */
  push(sample: TrailSample): void;
  /** Oldest first. */
  forEach(fn: (sample: TrailSample, index: number) => void): void;
  readonly size: number;
  /** Time of the newest sample, or null when empty. */
  readonly newestT: number | null;
  clear(): void;
};

/** A ring buffer of trail samples (about 470 at ~90 Hz), grown only if frames arrive faster. */
export function createPitchTrail(keepS = TRAIL_KEEP_S, initialCapacity = 1024): PitchTrail {
  let buf: (TrailSample | undefined)[] = new Array(initialCapacity);
  let head = 0; // index of the oldest sample
  let size = 0;

  const at = (i: number) => buf[(head + i) % buf.length] as TrailSample;

  function grow(): void {
    const next: (TrailSample | undefined)[] = new Array(buf.length * 2);
    for (let i = 0; i < size; i++) next[i] = at(i);
    buf = next;
    head = 0;
  }

  return {
    push(sample) {
      if (size === buf.length) grow();
      buf[(head + size) % buf.length] = sample;
      size++;
      while (size > 0 && sample.t - at(0).t > keepS) {
        buf[head] = undefined;
        head = (head + 1) % buf.length;
        size--;
      }
    },
    forEach(fn) {
      for (let i = 0; i < size; i++) fn(at(i), i);
    },
    get size() {
      return size;
    },
    get newestT() {
      return size ? at(size - 1).t : null;
    },
    clear() {
      buf = new Array(buf.length);
      head = 0;
      size = 0;
    },
  };
}

/** A drawable line piece, coloured by the zone of its newer end. */
export type TrailSegment = {
  readonly t0: number;
  readonly c0: number;
  readonly t1: number;
  readonly c1: number;
  readonly zone: TuneZone;
};

/**
 * The trail as line segments between consecutive samples. A segment is
 * broken (left out) when either sample is unvoiced, the gap is over
 * TRAIL_MAX_GAP_S, or the jump is over TRAIL_MAX_JUMP_CENTS.
 */
export function trailSegments(trail: Pick<PitchTrail, 'forEach'>, zones: Zones = DEFAULT_SCORING_CONFIG.zones): TrailSegment[] {
  const out: TrailSegment[] = [];
  let prev: TrailSample | null = null;
  trail.forEach((s) => {
    const a = prev;
    prev = s;
    if (!a || a.cents === null || s.cents === null) return;
    if (s.t - a.t > TRAIL_MAX_GAP_S + 1e-9) return;
    if (Math.abs(s.cents - a.cents) > TRAIL_MAX_JUMP_CENTS) return;
    out.push({ t0: a.t, c0: a.cents, t1: s.t, c1: s.cents, zone: tuneZoneOf(s.cents, zones) });
  });
  return out;
}
