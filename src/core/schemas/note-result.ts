import { int, nonEmptyStr, nonNegInt, nullable, num, oneOf, shape, validator } from './validate';

/** Scored-note vocabulary (AD-6). */
export type NoteState = 'correct' | 'offpitch' | 'wrong' | 'missed' | 'octave';
export const NOTE_STATES = ['correct', 'offpitch', 'wrong', 'missed', 'octave'] as const;

/** Self-contained so history never needs re-parsing (AD-8). Unique on (sessionId, noteKey). */
export type NoteResult = {
  sessionId: string;
  noteKey: string;
  measureIndex: number;
  expectedMidi: number;
  /** Fractional, sounding. Null when nothing was detected. */
  measuredMidi: number | null;
  /** Folded to the target's octave when `state` is `octave`. */
  centsFromTarget: number | null;
  state: NoteState;
  onsetMs: number | null;
};

export const validateNoteResult = validator<NoteResult>(
  'NoteResult',
  shape({
    sessionId: nonEmptyStr,
    noteKey: nonEmptyStr,
    measureIndex: nonNegInt,
    expectedMidi: int,
    measuredMidi: nullable(num),
    centsFromTarget: nullable(num),
    state: oneOf(...NOTE_STATES),
    onsetMs: nullable(num),
  }),
);
