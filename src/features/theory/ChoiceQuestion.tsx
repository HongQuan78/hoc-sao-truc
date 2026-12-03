import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { FEEDBACK_STYLE, NoteBadge } from '../../ui';
import { isFormControl } from './keys';

export type ChoiceQuestionProps = {
  /** Already rendered labels, 2–4. */
  options: readonly string[];
  answer: number;
  /** One line explaining the right answer, shown after a wrong pick. */
  why: string;
  onCorrect: () => void;
  /** Starts answered (returning to a step already done). */
  initiallySolved?: boolean;
};

/**
 * Exercise: Chọn đáp án (EXPERIENCE.md). 2–4 large answer buttons, keys
 * `1`–`4`. A wrong pick shows the right answer with a one-line why and
 * allows a retry; there is no penalty. Feedback is glyph + word + colour.
 */
export function ChoiceQuestion({ options, answer, why, onCorrect, initiallySolved = false }: ChoiceQuestionProps) {
  const t = useT();
  const [picked, setPicked] = useState<number | null>(initiallySolved ? answer : null);
  const solved = picked === answer;
  const onCorrectRef = useRef(onCorrect);
  onCorrectRef.current = onCorrect;

  const pick = (i: number) => {
    if (solved) return;
    setPicked(i);
    if (i === answer) onCorrectRef.current();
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

  return (
    <div className="stack" data-testid="choice-question">
      <div className="quiz-options" role="group">
        {options.map((label, i) => {
          const state = picked === i ? (i === answer ? 'correct' : 'wrong') : solved || picked === null || i !== answer ? undefined : 'answer';
          return (
            <button
              key={i}
              type="button"
              className="quiz-option type-title"
              data-state={state}
              aria-pressed={picked === i}
              aria-keyshortcuts={String(i + 1)}
              disabled={solved && i !== answer}
              onClick={() => pick(i)}
              data-testid="quiz-option"
            >
              <span className="quiz-option__key type-caption" aria-hidden="true">
                {i + 1}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <div role="status" aria-live="polite" data-testid="choice-feedback" data-result={solved ? 'correct' : picked === null ? '' : 'wrong'}>
        {solved && (
          <div className="row">
            <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />
            <span className="type-body-lg">{t('lesson.answer.correct')}</span>
          </div>
        )}
        {!solved && picked !== null && (
          <div className="stack">
            <div className="row">
              <NoteBadge kind="wrong" word={t(FEEDBACK_STYLE.wrong.wordKey)} />
              <span className="type-body-lg">{t('lesson.answer.wrong', { answer: options[answer] })}</span>
            </div>
            <p className="type-body-md">{why}</p>
            <p className="type-body-md muted">{t('lesson.answer.retry')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
