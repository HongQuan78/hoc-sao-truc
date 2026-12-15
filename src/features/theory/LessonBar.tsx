import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import type { Lesson } from '../../core/schemas';
import { CloseIcon, IconButton } from '../../ui';
import { LessonStepper } from './LessonStepper';

export type LessonBarProps = {
  /** The lesson once loaded; the loading and not-found states draw the bar without it. */
  lesson?: Lesson;
  /** Current step index; omit for a bar without the stepper. */
  current?: number;
  /** The lesson is finished: "Đã học xong" replaces "Bước n/m". */
  done?: boolean;
};

/**
 * The lesson bar (DESIGN.md → Lesson bar; it replaces the top bar): ✕ (exit,
 * progress is saved), the crumb "Nhạc lý / {chapter}", the title, "Bước n/m",
 * a minutes chip, and the stepper labelled with each step's type.
 */
export function LessonBar({ lesson, current, done = false }: LessonBarProps) {
  const t = useT();
  const steps = lesson?.steps;
  const withStepper = steps !== undefined && current !== undefined;
  return (
    <div className="lesson-bar" data-testid="lesson-bar">
      <div className="lesson-bar__top">
        <IconButton href={hrefs.theory()} label={t('nav.exitLesson')} bordered data-testid="lesson-exit">
          <CloseIcon />
        </IconButton>
        <div className="lesson-bar__heading">
          <p className="lesson-bar__crumb">
            {lesson ? t('lesson.bar.crumb', { chapter: t(`theory.chapter.${lesson.chapter}`) }) : t('theory.title')}
          </p>
          {lesson && <h1 className="lesson-bar__title">{t(lesson.titleKey)}</h1>}
        </div>
        {lesson && (
          <div className="lesson-bar__end">
            {withStepper &&
              (done ? (
                <span className="lesson-bar__done">{t('theory.card.done')}</span>
              ) : (
                <span className="lesson-bar__step" data-testid="lesson-bar-step">
                  {t('lesson.stepper.label', { n: Math.min(current + 1, steps.length), m: steps.length })}
                </span>
              ))}
            <span className="lesson-bar__chip">{t('lesson.bar.minutes', { minutes: lesson.minutes })}</span>
          </div>
        )}
      </div>
      {withStepper && (
        <div className="lesson-bar__stepper">
          <LessonStepper steps={steps} current={current} done={done} labelled />
        </div>
      )}
    </div>
  );
}
