import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { FEEDBACK_STYLE, NoteBadge } from '../../ui';
import { isFormControl } from './keys';

export type ChoiceQuestionProps = {
  /** Already rendered labels, 2–4. */
  options: readonly string[];
  answer: number;
  /** One line explaining the right answer, shown after any pick. */
  why: string;
  /**
   * Called once the question is answered: on any pick (a wrong pick reveals
   * the answer and moves on, EXPERIENCE.md → Chọn đáp án), or, with `retry`,
   * only on the right pick.
   */
  onAnswered: (correct: boolean, pick: number) => void;
  /** Starts answered (returning to a step already done). */
  initiallySolved?: boolean;
  /** The option picked on an earlier visit to this step (wins over `initiallySolved`). */
  initialPick?: number | null;
  /**
   * A wrong pick reveals the answer but leaves the tiles open until the right
   * one is picked (Thổi thử answered by choice: every note must be named).
   */
  retry?: boolean;
};

type TileState = 'correct' | 'wrong' | 'answer' | undefined;

/**
 * Exercise: Chọn đáp án (EXPERIENCE.md; key-lesson mock). 2–4 tiles with a kbd
 * badge, keys `1`–`4`. A right pick tints the tile and shows ✓ "Đúng"; a wrong
 * pick shows ✕ on it, marks the right tile "Đáp án đúng" and explains why,
 * with no penalty. Feedback is glyph + word + colour.
 */
export function ChoiceQuestion({ options, answer, why, onAnswered, initiallySolved = false, initialPick = null, retry = false }: ChoiceQuestionProps) {
  const t = useT();
  const [picked, setPicked] = useState<number | null>(initialPick ?? (initiallySolved ? answer : null));
  const solved = picked === answer;
  /** No more picks: solved, or (without retry) any pick. */
  const closed = solved || (!retry && picked !== null);
  const onAnsweredRef = useRef(onAnswered);
  onAnsweredRef.current = onAnswered;

  const pick = (i: number) => {
    if (closed) return;
    setPicked(i);
    if (i === answer) onAnsweredRef.current(true, i);
    else if (!retry) onAnsweredRef.current(false, i);
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || isFormControl(e.target, false)) return;
      const n = Number(e.key);
      if (!Number.isInteger(n) || n < 1 || n > options.length) return;
      e.preventDefault();
      pickRef.current(n - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [options.length]);

  const wrong = picked !== null && !solved;
  return (
    <div className="lesson-choice" data-testid="choice-question">
      <div className="quiz-tiles" role="group" aria-label={t('lesson.kind.choose')} data-count={options.length}>
        {options.map((label, i) => {
          const state: TileState = picked === i ? (i === answer ? 'correct' : 'wrong') : wrong && i === answer ? 'answer' : undefined;
          const dim = closed && state === undefined;
          return (
            <button
              key={i}
              type="button"
              className="quiz-tile"
              data-state={state}
              data-dim={dim ? 'true' : undefined}
              aria-pressed={picked === i}
              aria-keyshortcuts={String(i + 1)}
              disabled={closed && picked !== i}
              onClick={() => pick(i)}
              data-testid="quiz-option"
            >
              {/* Marks come first in the DOM (CSS orders them): the label stays the text's end. */}
              {state === 'answer' && <span className="quiz-tile__tag">{t('lesson.answer.tag')}</span>}
              {(state === 'correct' || state === 'wrong') && (
                <span className="quiz-tile__mark">
                  <NoteBadge kind={state} word={t(FEEDBACK_STYLE[state].wordKey)} />
                </span>
              )}
              {state === 'answer' && (
                <span className="quiz-tile__mark quiz-tile__mark--glyph" aria-hidden="true">
                  {FEEDBACK_STYLE.correct.glyph}
                </span>
              )}
              <span className="quiz-tile__key kbd fine-pointer-only" aria-hidden="true">
                {i + 1}
              </span>
              <span className="quiz-tile__label">{label}</span>
            </button>
          );
        })}
      </div>
      <div role="status" aria-live="polite" data-testid="choice-feedback" data-result={solved ? 'correct' : picked === null ? '' : 'wrong'}>
        {picked !== null && (
          <div className="lesson-feedback" data-tone={solved ? 'correct' : 'wrong'}>
            <span className="lesson-feedback__glyph" aria-hidden="true">
              {solved ? FEEDBACK_STYLE.correct.glyph : FEEDBACK_STYLE.wrong.glyph}
            </span>
            <div className="lesson-feedback__text">
              <p className="lesson-feedback__title">{solved ? t('lesson.answer.correct') : t('lesson.answer.wrong', { answer: options[answer] })}</p>
              <p>{why}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
