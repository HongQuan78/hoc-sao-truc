import type { NoteState } from '../core/schemas';
import type { TapTiming, TuneZone } from '../core/scoring';

/** Every feedback vocabulary the UI can show (AD-6). */
export type FeedbackKind = NoteState | TuneZone | TapTiming;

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
  // Gõ nhịp (DESIGN.md → Rhythm pad: green on time, amber early or late).
  early: { glyph: '«', wordKey: 'note.tap.early', tone: 'offpitch' },
  ontime: { glyph: '✓', wordKey: 'note.tap.ontime', tone: 'correct' },
  late: { glyph: '»', wordKey: 'note.tap.late', tone: 'offpitch' },
};

/** The octave glyph for an octave below (DESIGN.md: ↑8 / ↓8). */
export const OCTAVE_DOWN_GLYPH = '↓8';

/** The style of a feedback kind; an octave error picks ↑8 or ↓8 by `octaveDir`. */
export function feedbackStyleOf(kind: FeedbackKind, octaveDir?: 1 | -1): FeedbackStyle {
  const style = FEEDBACK_STYLE[kind];
  return kind === 'octave' && octaveDir === -1 ? { ...style, glyph: OCTAVE_DOWN_GLYPH } : style;
}

/** The mark shape per tone, so feedback is never colour-only (DESIGN.md → feedback-mark). */
export type FeedbackShape = 'circle' | 'diamond' | 'square' | 'pill';
export const FEEDBACK_SHAPE: Record<FeedbackTone, FeedbackShape> = {
  correct: 'circle',
  offpitch: 'diamond',
  wrong: 'square',
  octave: 'pill',
};
