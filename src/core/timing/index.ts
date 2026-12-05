/**
 * Pure transport maths (AD-7): beats ↔ AudioContext seconds through an
 * anchor, tempo re-anchoring, A–B loop wrap, the metronome click grid and
 * "which note is sounding at beat b". Beats are quarter notes on the
 * unrolled ExpectedNote axis. No clocks here: callers pass the time in.
 */

export const TEMPO_MIN_PCT = 25;
export const TEMPO_MAX_PCT = 150;
export const TEMPO_STEP_PCT = 5;
export const TEMPO_DEFAULT_PCT = 100;

const EPS = 1e-9;

/** A tempo segment: beat `beat0` sounds at context time `t0`, at `bpm × pct/100` quarter beats per minute. */
export type Anchor = { t0: number; beat0: number; bpm: number; pct: number };

/** A half-open beat range [startBeat, endBeat). */
export type BeatRange = { startBeat: number; endBeat: number };

/** A whole-bar loop by timeline index (inclusive), as the transport store holds it. */
export type BarLoop = { startMeasure: number; endMeasure: number };

/** What the timing helpers need from a timeline bar (core/musicxml `TimelineBar`). */
export type BarLike = { startBeat: number; lengthBeat: number; beats: number; beatType: number };

export type Click = { beat: number; accent: boolean };

/** Snaps to the 5% grid inside 25–150%. */
export function clampTempo(pct: number): number {
  if (!Number.isFinite(pct)) return TEMPO_DEFAULT_PCT;
  const snapped = Math.round(pct / TEMPO_STEP_PCT) * TEMPO_STEP_PCT;
  return Math.min(TEMPO_MAX_PCT, Math.max(TEMPO_MIN_PCT, snapped));
}

/** Seconds per quarter beat = 60 / (bpm × pct/100). */
export const secondsPerBeat = (bpm: number, pct: number): number => 60 / (bpm * (pct / 100));

export const beatToTime = (a: Anchor, beat: number): number => a.t0 + (beat - a.beat0) * secondsPerBeat(a.bpm, a.pct);

export const timeToBeat = (a: Anchor, t: number): number => a.beat0 + (t - a.t0) / secondsPerBeat(a.bpm, a.pct);

/** A new segment from `beat` on at tempo `pct`, continuous with `a` (no jump). */
export const reanchorAtBeat = (a: Anchor, beat: number, pct: number): Anchor => ({ t0: beatToTime(a, beat), beat0: beat, bpm: a.bpm, pct });

/** A new segment from time `t` on at tempo `pct`, continuous with `a`. */
export const reanchorAtTime = (a: Anchor, t: number, pct: number): Anchor => ({ t0: t, beat0: timeToBeat(a, t), bpm: a.bpm, pct });

/** A step of the tempo map (core/musicxml `TempoPoint`): from `beat` on, `bpm` at 100%. */
export type TempoLike = { beat: number; bpm: number };

/** Used only for an empty map (the parser never builds one). */
const FALLBACK_BPM = 100;

/** The bpm in force at `beat`: the last point with `beat ≤ b` (the first point before any). */
export function tempoAt(tempos: readonly TempoLike[], beat: number): number {
  let bpm = tempos[0]?.bpm ?? FALLBACK_BPM;
  for (const p of tempos) {
    if (p.beat <= beat + EPS) bpm = p.bpm;
    else break;
  }
  return bpm;
}

/** The first tempo point strictly after `afterBeat`, or null. */
export function nextTempoPoint<T extends TempoLike>(tempos: readonly T[], afterBeat: number): T | null {
  return tempos.find((p) => p.beat > afterBeat + EPS) ?? null;
}

/** Seconds from `fromBeat` to `toBeat` across the map's points, at tempo `pct` (0 when `toBeat ≤ fromBeat`). */
export function spanSeconds(tempos: readonly TempoLike[], fromBeat: number, toBeat: number, pct: number): number {
  let s = 0;
  let beat = fromBeat;
  while (beat < toBeat - EPS) {
    const next = nextTempoPoint(tempos, beat);
    const until = next && next.beat < toBeat ? next.beat : toBeat;
    s += (until - beat) * secondsPerBeat(tempoAt(tempos, beat), pct);
    beat = until;
  }
  return s;
}

/**
 * The segment after a loop wrap: the loop start sounds when `a` reaches the
 * loop end (or `atBeat`, when scheduling already ran past the end). With a
 * tempo map the new segment takes the bpm in force at the loop start.
 */
export const wrapAnchor = (a: Anchor, loop: BeatRange, atBeat = loop.endBeat, tempos?: readonly TempoLike[]): Anchor => ({
  t0: beatToTime(a, Math.max(loop.endBeat, atBeat)),
  beat0: loop.startBeat,
  bpm: tempos ? tempoAt(tempos, loop.startBeat) : a.bpm,
  pct: a.pct,
});

/** The segment in force at time `t`: the last one with `t0 ≤ t` (the first one before any). */
export function anchorAt(anchors: readonly Anchor[], t: number): Anchor | null {
  let found: Anchor | null = anchors[0] ?? null;
  for (const a of anchors) {
    if (a.t0 <= t + EPS) found = a;
    else break;
  }
  return found;
}

/**
 * The beat sounding at time `t`, given segments ordered by `t0`. Raw: never
 * clamped to the song, and extrapolated from the first segment before it.
 */
export function positionAt(anchors: readonly Anchor[], t: number): number | null {
  const a = anchorAt(anchors, t);
  return a ? timeToBeat(a, t) : null;
}

/**
 * Latency compensation (AD-7): a mic frame stamped `t` (context seconds) was
 * played at `t − offsetMs/1000`. Called only from app/practice.
 */
export const align = (t: number, offsetMs: number): number => t - offsetMs / 1000;

/** A bar's nominal length in quarter beats from its signature (4/4 → 4, 6/8 → 3). */
export const barLengthOf = (sig: { beats: number; beatType: number }): number => (sig.beats * 4) / sig.beatType;

/** One metronome click spans 4/beatType quarter beats. */
export const clickLengthOf = (sig: { beatType: number }): number => 4 / sig.beatType;

/**
 * The clicks of one bar: one per signature beat, the first beat accented. A
 * pickup (shorter than its signature) keeps the bar's last beats, so a
 * one-beat pickup in 3/4 clicks once, unaccented, on beat 3.
 */
export function clickBeats(bar: BarLike): Click[] {
  const len = clickLengthOf(bar);
  const end = bar.startBeat + bar.lengthBeat;
  const offset = bar.lengthBeat - barLengthOf(bar);
  const first = offset < 0 ? bar.startBeat + offset : bar.startBeat;
  const out: Click[] = [];
  for (let k = 0; first + k * len < end - EPS; k++) {
    const beat = first + k * len;
    if (beat >= bar.startBeat - EPS) out.push({ beat, accent: k % bar.beats === 0 });
  }
  return out;
}

/** Every click of the song in order. */
export const songClicks = (bars: readonly BarLike[]): Click[] => bars.flatMap(clickBeats);

/** One full bar of clicks in `sig`, ending at `startBeat` (count-in; the first click accented). */
export function countInClicks(startBeat: number, sig: { beats: number; beatType: number }): Click[] {
  const len = clickLengthOf(sig);
  const from = startBeat - barLengthOf(sig);
  return Array.from({ length: Math.max(1, Math.round(sig.beats)) }, (_, k) => ({ beat: from + k * len, accent: k === 0 }));
}

/** Index of the first item with `startBeat ≥ beat` (items sorted by `startBeat`); `items.length` if none. */
export function lowerBound(items: readonly { startBeat: number }[], beat: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].startBeat < beat - EPS) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Index of the note sounding (or last started) at `beat`: the last with `startBeat ≤ beat`; −1 before the first. */
export function noteAtBeat(notes: readonly { startBeat: number }[], beat: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].startBeat <= beat + EPS) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Index of the bar containing `beat`, clamped to the timeline (0 for an empty one). */
export function barAtBeat(bars: readonly { startBeat: number }[], beat: number): number {
  return Math.max(0, noteAtBeat(bars, beat));
}

/** The beat range of a whole-bar loop, or null when it does not fit the timeline. */
export function loopRange(bars: readonly BarLike[], loop: BarLoop): BeatRange | null {
  const a = bars[loop.startMeasure];
  const b = bars[loop.endMeasure];
  if (!a || !b || loop.endMeasure < loop.startMeasure) return null;
  return { startBeat: a.startBeat, endBeat: b.startBeat + b.lengthBeat };
}

/** A loop with A ≤ B. */
export const normaliseLoop = (a: number, b: number): BarLoop => ({ startMeasure: Math.min(a, b), endMeasure: Math.max(a, b) });

/** The end of the song: the end of the last bar, or of the last note if it rings past it. */
export function songEndBeat(bars: readonly BarLike[], notes: readonly { startBeat: number; durationBeat: number }[]): number {
  const last = bars.at(-1);
  const barsEnd = last ? last.startBeat + last.lengthBeat : 0;
  const notesEnd = notes.reduce((m, n) => Math.max(m, n.startBeat + n.durationBeat), 0);
  return Math.max(barsEnd, notesEnd);
}

export * from './latency';
