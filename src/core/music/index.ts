/**
 * Music logic owned by the pure core (AD-1, AD-4): tông, range, fingering
 * lookup, display-name tokens and A4 calibration maths. Display strings are
 * never produced here — only `{ key, params }` tokens rendered through t().
 */
import type { FingeringChart, FingeringEntry, NamingSettings } from '../schemas';

/** An i18n token: rendered by the UI as `t(key, params)` (AD-4, AD-11). */
export type NameToken = { key: string; params: Record<string, string | number> };

/**
 * The style names are rendered in. 'off' only hides names on the sheet; every
 * other caller (Tuner, setup, import) still needs a name, so it reads as solfège.
 */
export const nameStyleOf = (style: NamingSettings['style']): 'solfege' | 'letter' => (style === 'off' ? 'solfege' : style);

// ---- Tông -------------------------------------------------------------

/** The tông offered by setup (2026-11-18 decision), in display order. */
export const TONGS = ['C', 'D', 'E', 'F', 'G', 'A', 'Bb'] as const;
export type Tong = (typeof TONGS)[number];

const TONG_PC_KEY: Record<Tong, string> = { C: 'C', D: 'D', E: 'E', F: 'F', G: 'G', A: 'A', Bb: 'Bflat' };

export const isTong = (v: string): v is Tong => (TONGS as readonly string[]).includes(v);

/** Display token for a flute's tông, e.g. Rê / D, Si♭ / B♭ (no octave). */
export function tongName(tong: string, naming: Pick<NamingSettings, 'style'>): NameToken {
  const pc = isTong(tong) ? TONG_PC_KEY[tong] : 'C';
  return { key: `note.${nameStyleOf(naming.style)}.${pc}`, params: { octave: '' } };
}

// ---- Range -------------------------------------------------------------

export type MidiRange = { readonly low: number; readonly high: number };

/** The flute's playable range, derived from its chart and never stored (AD-4). */
export function rangeOf(chart: FingeringChart): MidiRange {
  let low = Infinity;
  let high = -Infinity;
  for (const e of chart.entries) {
    if (e.midi < low) low = e.midi;
    if (e.midi > high) high = e.midi;
  }
  return { low, high };
}

/** The lowest note: every hole covered. */
export const lowestMidiOf = (chart: FingeringChart): number => rangeOf(chart).low;

export const inRange = (midi: number, range: MidiRange): boolean => {
  const n = Math.round(midi);
  return n >= range.low && n <= range.high;
};

// ---- Fingering ---------------------------------------------------------

/** The chart entry for the nearest semitone, or null when the flute can't play it. */
export function fingeringFor(midi: number, chart: FingeringChart): FingeringEntry | null {
  const n = Math.round(midi);
  return chart.entries.find((e) => e.midi === n) ?? null;
}

/** Fingering-name token ("bịt 3 lỗ"): the key comes from content, the params from the holes. */
export function fingeringNameOf(entry: FingeringEntry): NameToken {
  const closed: number[] = [];
  const half: number[] = [];
  entry.holes.forEach((h, i) => {
    if (h === 'closed') closed.push(i + 1);
    else if (h === 'half') half.push(i + 1);
  });
  return { key: entry.nameKey, params: { n: closed.length, closed: closed.join(', '), half: half.join(', ') } };
}

const REGISTER_KEY = { low: 'fingering.register.low', high: 'fingering.register.high', high2: 'fingering.register.highest' } as const;

/** Register hint token, or null for the base register. */
export function registerOf(entry: FingeringEntry): NameToken | null {
  return entry.register === 'base' ? null : { key: REGISTER_KEY[entry.register], params: {} };
}

// ---- Naming ------------------------------------------------------------

const SHARP_KEYS = ['C', 'Csharp', 'D', 'Dsharp', 'E', 'F', 'Fsharp', 'G', 'Gsharp', 'A', 'Asharp', 'B'] as const;
const FLAT_KEYS = ['C', 'Dflat', 'D', 'Eflat', 'E', 'F', 'Gflat', 'G', 'Aflat', 'A', 'Bflat', 'B'] as const;

export type NoteNameToken = NameToken & {
  /** The fingering name for this note when `naming.fingeringNames` is on and the chart has it. */
  fingering: NameToken | null;
};

/**
 * Display tokens for a (possibly fractional) MIDI number under the learner's
 * naming settings (AD-4). The catalog value carries an `{octave}` slot, which
 * is empty unless octave numbers are on.
 */
export function naming(midi: number, settings: NamingSettings, chart: FingeringChart | null): NoteNameToken {
  const n = Math.round(midi);
  const pc = ((n % 12) + 12) % 12;
  const pcKey = (settings.accidentals === 'flat' ? FLAT_KEYS : SHARP_KEYS)[pc];
  const entry = chart && settings.fingeringNames ? fingeringFor(n, chart) : null;
  return {
    key: `note.${nameStyleOf(settings.style)}.${pcKey}`,
    params: { octave: settings.octaveNumbers ? Math.floor(n / 12) - 1 : '' },
    fingering: entry ? fingeringNameOf(entry) : null,
  };
}

/** Every `note.*` key `naming` / `tongName` can return (for catalog coverage tests). */
export function allNoteKeys(): string[] {
  const keys = new Set<string>();
  for (const style of ['solfege', 'letter']) {
    for (const k of [...SHARP_KEYS, ...FLAT_KEYS]) keys.add(`note.${style}.${k}`);
  }
  return [...keys];
}

// ---- A4 calibration ----------------------------------------------------

export const A4_MIN_HZ = 438;
export const A4_MAX_HZ = 445;
export const A4_STEP_HZ = 0.5;

const roundToStep = (hz: number) => Math.round(hz / A4_STEP_HZ) * A4_STEP_HZ;

/**
 * Suggested A4 from the measured lowest note (CAP-1): a4 · 2^((measured − lowest)/12),
 * rounded to 0.5 Hz. `measuredMidi` is fractional and was computed with `a4Hz`.
 */
export function suggestA4(a4Hz: number, measuredMidi: number, lowestMidi: number): number {
  return roundToStep(a4Hz * 2 ** ((measuredMidi - lowestMidi) / 12));
}

export const isAcceptableA4 = (hz: number): boolean => hz >= A4_MIN_HZ && hz <= A4_MAX_HZ;

/** Clamps and rounds a stepper value into 438–445 Hz in 0.5 Hz steps. */
export const clampA4 = (hz: number): number => Math.min(A4_MAX_HZ, Math.max(A4_MIN_HZ, roundToStep(hz)));

export * from './range-check';
