import { validateInstrumentProfile, type InstrumentProfile } from './instrument-profile';
import {
  int,
  nonEmptyStr,
  nonNegInt,
  nullable,
  num,
  oneOf,
  positive,
  shape,
  type Check,
  validator,
} from './validate';

export type PracticeMode = 'wait' | 'tempo';

/** Inclusive measure-index range of an A–B loop. */
export type AbSection = { fromMeasure: number; toMeasure: number };

/** Persisted part of the AD-6 ScoringConfig (`onTimeMs` is a function of tempo, not stored). */
export type ScoringConfigSnapshot = {
  rightNoteCents: number;
  zones: { in: number; near: number };
  heldMinMs: number;
  durationRatio: number;
};

export type RunSnapshot = {
  profile: InstrumentProfile;
  scoringConfig: ScoringConfigSnapshot;
  offsets: { micOffsetMs: number; tapOffsetMs: number };
  transpose: number;
  tempoPct: number;
};

export type PracticeSession = {
  id: string;
  scoreId: string;
  profileId: string;
  at: number;
  mode: PracticeMode;
  tempoPct: number;
  abSection: AbSection | null;
  snapshot: RunSnapshot;
  pctCorrect: number;
  meanCents: number | null;
  /** Tempo mode only. */
  pctOnTime: number | null;
};

const profileCheck: Check = (v, p) => {
  const r = validateInstrumentProfile(v);
  return r.ok ? null : `${p}: ${r.error.detail ?? 'invalid profile'}`;
};

const pct: Check = (v, p) =>
  num(v, p) ?? ((v as number) >= 0 && (v as number) <= 100 ? null : `${p}: expected 0..100`);

export const validatePracticeSession = validator<PracticeSession>(
  'PracticeSession',
  shape({
    id: nonEmptyStr,
    scoreId: nonEmptyStr,
    profileId: nonEmptyStr,
    at: num,
    mode: oneOf('wait', 'tempo'),
    tempoPct: positive,
    abSection: nullable(shape({ fromMeasure: nonNegInt, toMeasure: nonNegInt })),
    snapshot: shape({
      profile: profileCheck,
      scoringConfig: shape({
        rightNoteCents: positive,
        zones: shape({ in: positive, near: positive }),
        heldMinMs: positive,
        durationRatio: positive,
      }),
      offsets: shape({ micOffsetMs: num, tapOffsetMs: num }),
      transpose: int,
      tempoPct: positive,
    }),
    pctCorrect: pct,
    meanCents: nullable(num),
    pctOnTime: nullable(pct),
  }),
);
