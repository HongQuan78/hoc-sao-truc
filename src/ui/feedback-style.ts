import type { NoteState } from '../core/schemas';
import type { TuneZone } from '../core/scoring';

/** Every feedback vocabulary the UI can show (AD-6). */
export type FeedbackKind = NoteState | TuneZone;

export type FeedbackTone = 'correct' | 'offpitch' | 'wrong' | 'octave';

export type FeedbackStyle = {
  /** Shape that pairs with the colour, so feedback is never colour-only. */
  glyph: string;
  /** i18n key of the word that pairs with the glyph. */
  wordKey: string;
  tone: FeedbackTone;
};

/** The one mapping from vocabulary to glyph + word + DESIGN.md style (AD-6). */
export const FEEDBACK_STYLE: Record<FeedbackKind, FeedbackStyle> = {
  correct: { glyph: '✓', wordKey: 'note.state.correct', tone: 'correct' },
  offpitch: { glyph: '∿', wordKey: 'note.state.offpitch', tone: 'offpitch' },
  wrong: { glyph: '✕', wordKey: 'note.state.wrong', tone: 'wrong' },
  missed: { glyph: '✕', wordKey: 'note.state.missed', tone: 'wrong' },
  octave: { glyph: '↑8', wordKey: 'note.state.octave', tone: 'octave' },
  in: { glyph: '✓', wordKey: 'note.zone.in', tone: 'correct' },
  near: { glyph: '∿', wordKey: 'note.zone.near', tone: 'offpitch' },
  far: { glyph: '✕', wordKey: 'note.zone.far', tone: 'wrong' },
};
