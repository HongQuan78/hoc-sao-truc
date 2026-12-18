import { int, nonEmptyStr, nonNegInt, num, positive, shape, str, validator } from './validate';

/** `measureIndex:beatInMeasure:passIndex` — the only join key (AD-13). */
export type NoteKey = string;

/**
 * Derived cache row (AD-5, AD-13), keyed by (scoreId, revision, transpose, parserVersion)
 * and rebuilt on mismatch.
 */
export type ExpectedNote = {
  scoreId: string;
  /** The score revision the rows were derived from: a starter's contentVersion, 1 for a guest import. */
  revision: number;
  transpose: number;
  parserVersion: number;
  noteKey: NoteKey;
  measureIndex: number;
  measureLabel: string;
  beatInMeasure: number;
  startBeat: number;
  durationBeat: number;
  passIndex: number;
  /** Sounding pitch. */
  midi: number;
};

export const validateExpectedNote = validator<ExpectedNote>(
  'ExpectedNote',
  shape({
    scoreId: nonEmptyStr,
    revision: nonNegInt,
    transpose: int,
    parserVersion: nonNegInt,
    noteKey: nonEmptyStr,
    measureIndex: nonNegInt,
    measureLabel: str,
    beatInMeasure: num,
    startBeat: num,
    durationBeat: positive,
    passIndex: nonNegInt,
    midi: int,
  }),
);
