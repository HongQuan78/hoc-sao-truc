import {
  int,
  nonEmptyStr,
  nonNegInt,
  num,
  oneOf,
  optional,
  positive,
  shape,
  str,
  validator,
} from './validate';

export type ScoreSource = 'midi' | 'musicxml' | 'starter';

export type TimeSignature = { beats: number; beatType: number };

/** `musicXml` is normalised, uncompressed and never rewritten (AD-5). */
export type Score = {
  /** `crypto.randomUUID()`, or `starter:<slug>` for starter songs. */
  id: string;
  title: string;
  source: ScoreSource;
  musicXml: string;
  /** Semitones, applied to a derived copy only. */
  transpose: number;
  /** Quarter-note beats per minute from the source. */
  originalTempoBpm: number;
  timeSignature: TimeSignature;
  /** Circle-of-fifths position, −7..7. */
  keyFifths: number;
  importedAt: number;
  /** Starter songs only. */
  contentVersion?: number;
};

export const validateScore = validator<Score>(
  'Score',
  shape({
    id: nonEmptyStr,
    title: str,
    source: oneOf('midi', 'musicxml', 'starter'),
    musicXml: nonEmptyStr,
    transpose: int,
    originalTempoBpm: positive,
    timeSignature: shape({ beats: positive, beatType: positive }),
    keyFifths: (v, p) => int(v, p) ?? ((v as number) >= -7 && (v as number) <= 7 ? null : `${p}: expected −7..7`),
    importedAt: num,
    contentVersion: optional(nonNegInt),
  }),
);

/** The revision a Score's derived notes are keyed by: a starter's contentVersion, 1 for a guest import (AD-8). */
export const scoreRevision = (score: Pick<Score, 'contentVersion'>): number => score.contentVersion ?? 1;
