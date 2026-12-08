import { CheckIcon } from './icons';

export type StepProgressProps = {
  /** Accessible name of the list ("Các bước thiết lập"). */
  label: string;
  /** Step names, in order. */
  steps: readonly string[];
  /** Index of the current step; earlier steps are done, later ones upcoming. */
  current: number;
  /** Visually hidden word after each done step's name ("Đã xong"), so state is not colour-only. */
  doneLabel: string;
};

type StepState = 'done' | 'current' | 'upcoming';

/**
 * Numbered 22px steps joined by connectors (key-welcome-setup mock). The
 * current step has `aria-current="step"`; upcoming steps use
 * on-surface-variant, since faint text fails AA.
 */
export function StepProgress({ label, steps, current, doneLabel }: StepProgressProps) {
  return (
    <ol className="step-progress" aria-label={label}>
      {steps.map((name, i) => {
        const state: StepState = i < current ? 'done' : i === current ? 'current' : 'upcoming';
        return (
          <li key={i} className="step-progress__step" data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            {i > 0 && <span className="step-progress__bar" aria-hidden="true" />}
            <span className="step-progress__dot" aria-hidden="true">
              {state === 'done' ? <CheckIcon /> : i + 1}
            </span>
            <span className="step-progress__name">{name}</span>
            {state === 'done' && <span className="visually-hidden">{doneLabel}</span>}
          </li>
        );
      })}
    </ol>
  );
}
