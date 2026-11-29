/**
 * The Tuner's per-frame state machine (CAP-2). Pure: fed one PitchFrame at a
 * time, it returns the low-rate `status` (what React renders: note, zone,
 * hint) and the high-rate `reading` (what the rAF loop draws through refs).
 * All timing uses the frames' own AudioContext time.
 */
import { tuneZoneOf, tunerCentsOf, type PitchFrame } from '../../core/pitch';
import { SILENCE_HINT_MS } from '../../app/practice/held-session';
import { DEFAULT_SCORING_CONFIG, isAir, type TuneZone } from '../../core/scoring';

/** The last stable note stays readable this long after the sound stops (EXPERIENCE.md). */
export const HOLD_MS = 600;
/** A new nearest semitone must hold this many consecutive voiced frames before the name changes. */
export const STABLE_FRAMES = 3;
/** The air hint outlives the last air frame by this much, so it doesn't flicker. */
export const AIR_HOLD_MS = 500;

export type TunerHint = 'idle' | 'air' | 'silence' | 'in' | 'sharp' | 'flat';

export type TunerStatus = {
  /** The shown (stable) note as integer MIDI, or null for "—". */
  readonly note: number | null;
  readonly zone: TuneZone | null;
  /** Direction of the deviation: +1 sharp, −1 flat, 0 in tune or nothing shown. */
  readonly dir: 1 | -1 | 0;
  readonly hint: TunerHint;
};

export type TunerReading = {
  readonly t: number;
  /** The current frame is voiced. */
  readonly voiced: boolean;
  /** The shown note (live or held), or null. */
  readonly note: number | null;
  /** Cents from the shown note (0 when nothing is shown). */
  readonly cents: number;
  readonly hz: number | null;
};

export type TunerStep = { status: TunerStatus; reading: TunerReading };

export const IDLE_STATUS: TunerStatus = { note: null, zone: null, dir: 0, hint: 'idle' };

export const sameStatus = (a: TunerStatus | null, b: TunerStatus): boolean =>
  !!a && a.note === b.note && a.zone === b.zone && a.dir === b.dir && a.hint === b.hint;

export type TunerModel = { step(frame: PitchFrame, gateRms: number): TunerStep };

export function createTunerModel(zones = DEFAULT_SCORING_CONFIG.zones): TunerModel {
  let firstT: number | null = null;
  let shown: number | null = null;
  let candidate: number | null = null;
  let candidateCount = 0;
  let lastVoicedT: number | null = null;
  let lastSoundT: number | null = null;
  let lastAirT: number | null = null;
  let cents = 0;
  let hz: number | null = null;

  return {
    step(frame, gateRms) {
      const t = frame.t;
      firstT ??= t;
      const voiced = frame.midi !== null;

      if (frame.midi !== null) {
        lastSoundT = t;
        const n = Math.round(frame.midi);
        if (n === shown) {
          candidate = null;
          candidateCount = 0;
        } else {
          candidateCount = candidate === n ? candidateCount + 1 : 1;
          candidate = n;
          if (candidateCount >= STABLE_FRAMES) {
            shown = n;
            candidate = null;
            candidateCount = 0;
          }
        }
        if (shown !== null) {
          // While a neighbour is still a candidate, the marker leans on the shown note (clamped by the ribbon).
          cents = shown === n ? tunerCentsOf(frame.midi) : Math.round(10_000 * (frame.midi - shown)) / 100;
          hz = frame.hz;
          lastVoicedT = t;
        }
      } else {
        candidate = null;
        candidateCount = 0;
        if (isAir(frame, gateRms)) {
          lastAirT = t;
          lastSoundT = t;
        }
        if (shown !== null && lastVoicedT !== null && (t - lastVoicedT) * 1000 > HOLD_MS) {
          shown = null;
          cents = 0;
          hz = null;
        }
      }

      let status: TunerStatus;
      if (shown !== null) {
        const zone = tuneZoneOf(cents, zones);
        const dir = zone === 'in' ? 0 : cents > 0 ? 1 : -1;
        status = { note: shown, zone, dir, hint: zone === 'in' ? 'in' : dir > 0 ? 'sharp' : 'flat' };
      } else if (lastAirT !== null && (t - lastAirT) * 1000 <= AIR_HOLD_MS) {
        status = { ...IDLE_STATUS, hint: 'air' };
      } else if ((t - (lastSoundT ?? firstT)) * 1000 >= SILENCE_HINT_MS) {
        status = { ...IDLE_STATUS, hint: 'silence' };
      } else {
        status = IDLE_STATUS;
      }

      return { status, reading: { t, voiced, note: shown, cents: shown === null ? 0 : cents, hz: shown === null ? null : hz } };
    },
  };
}
