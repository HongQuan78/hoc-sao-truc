import { useT } from '../../app/i18n';
import type { LessonStep } from '../../core/schemas';
import { CheckIcon } from '../../ui';

export type LessonStepperProps = {
  steps: readonly LessonStep[];
  /** Index of the current step (`steps.length` once finished). */
  current: number;
  /** Every segment done (the finished lesson). */
  done?: boolean;
  /** A label under each segment naming its step type (the lesson bar); off for the hero preview. */
  labelled?: boolean;
};

/**
 * Lesson stepper (DESIGN.md → lesson-stepper): 6px segments with 4px gaps,
 * done in primary, the current one primary-strong ("now"), the rest
 * outline-variant. In the lesson bar each segment carries its step type.
 */
export function LessonStepper({ steps, current, done = false, labelled = false }: LessonStepperProps) {
  const t = useT();
  const total = steps.length;
  const now = Math.min(current + 1, total);
  return (
    <div
      className="lesson-stepper"
      data-labelled={labelled ? 'true' : 'false'}
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={now}
      aria-valuetext={t('lesson.stepper.label', { n: now, m: total })}
      data-testid="lesson-stepper"
    >
      {steps.map((s, i) => {
        const state = done || i < current ? 'done' : i === current ? 'current' : 'todo';
        return (
          <span key={i} className="lesson-stepper__step" data-state={state}>
            <span className="lesson-stepper__segment" data-state={state} />
            {labelled && (
              <span className="lesson-stepper__label" data-testid="lesson-stepper-label">
                {state === 'done' && <CheckIcon />}
                {t(`lesson.kind.${s.type}`)}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
