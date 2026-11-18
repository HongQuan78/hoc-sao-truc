import { FEEDBACK_STYLE, type FeedbackKind } from './feedback-style';

export type NoteBadgeProps = {
  kind: FeedbackKind;
  /** The translated word for `FEEDBACK_STYLE[kind].wordKey`. */
  word: string;
  /** Optional trailing detail, already formatted (e.g. "+18c"). */
  detail?: string;
  /** Overrides the glyph, e.g. "↓8" for an octave below. */
  glyph?: string;
};

/** Feedback chip: glyph + word + colour, never colour alone (DESIGN.md → feedback-chip). */
export function NoteBadge({ kind, word, detail, glyph }: NoteBadgeProps) {
  const style = FEEDBACK_STYLE[kind];
  return (
    <span className={`note-badge note-badge--${style.tone}`} data-kind={kind}>
      <span className="note-badge__glyph" aria-hidden="true">
        {glyph ?? style.glyph}
      </span>
      <span>{word}</span>
      {detail && <span className="type-numeric">{detail}</span>}
    </span>
  );
}
