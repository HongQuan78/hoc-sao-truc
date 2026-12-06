import { useT } from '../../app/i18n';

/**
 * Lesson stepper (DESIGN.md → lesson-stepper): bamboo-node segments, done in
 * primary, the current one primary-strong ("now"), the rest outline-variant.
 */
export function LessonStepper({ current, total, done = false }: { current: number; total: number; done?: boolean }) {
  const t = useT();
  return (
    <div
      className="lesson-stepper"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={Math.min(current + 1, total)}
      aria-valuetext={t('lesson.stepper.label', { n: Math.min(current + 1, total), m: total })}
      data-testid="lesson-stepper"
    >
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className="lesson-stepper__segment" data-state={done || i < current ? 'done' : i === current ? 'current' : 'todo'} />
      ))}
    </div>
  );
}
