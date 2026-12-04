import { useEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { useTheoryStore } from '../../app/stores/theory-store';
import { backTarget, stepShift } from '../../core/lessons';
import { starterScoreId, type FingeringChart, type Lesson, type LessonStep } from '../../core/schemas';
import { FEEDBACK_STYLE, NoteBadge } from '../../ui';
import { ChoiceQuestion } from './ChoiceQuestion';
import { isFormControl } from './keys';
import { LessonStaff, useNoteName } from './LessonStaff';
import { LessonStepper } from './LessonStepper';
import { ListenStep } from './ListenStep';
import { optionLabel } from './options';
import { PlayStep } from './PlayStep';
import { TapStep } from './TapStep';

export type LessonPlayerProps = {
  lesson: Lesson;
  chart: FingeringChart | null;
  /** Where this visit starts (the saved step, or 0). */
  startStep: number;
};

const SEPARATOR = ' · ';

function promptKeyOf(step: LessonStep): string {
  return step.type === 'explain' ? step.textKey : step.promptKey;
}

/** The summary card: no points or badges, a quiet ✓ and a link into practice. */
function LessonDone({ lesson, onAgain }: { lesson: Lesson; onAgain: () => void }) {
  const t = useT();
  const songId = lesson.practiceSong ? starterScoreId(lesson.practiceSong) : null;
  const songTitle = useLibraryStore((s) => (songId ? s.scores.find((x) => x.id === songId)?.title : undefined));
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="card lesson-done" data-testid="lesson-done">
      <div className="row">
        <NoteBadge kind="correct" word={t(FEEDBACK_STYLE.correct.wordKey)} />
        <h2 className="type-headline-md" tabIndex={-1} ref={heading}>
          {t('lesson.done.title')}
        </h2>
      </div>
      <p className="type-body-lg">{t(lesson.summaryKey)}</p>
      {songId && songTitle && (
        <a className="button button--primary" href={hrefs.song(songId)} data-testid="lesson-practice-link">
          {t('lesson.done.practice', { song: songTitle })}
        </a>
      )}
      <div className="row">
        <a className="button button--secondary" href={hrefs.theory()}>
          {t('lesson.done.back')}
        </a>
        <button type="button" className="button button--secondary" onClick={onAgain}>
          {t('lesson.done.again')}
        </button>
      </div>
    </div>
  );
}

/**
 * The lesson player (EXPERIENCE.md → Lesson stepper): "Tiếp" moves forward,
 * `←` goes back to the nearest explanation step and "Tiếp" then returns to
 * the furthest step reached (kept in memory only). The current step is saved
 * on every step change and when the lesson is left (✕ or any navigation).
 */
export function LessonPlayer({ lesson, chart, startStep }: LessonPlayerProps) {
  const t = useT();
  const name = useNoteName();
  const steps = lesson.steps;
  const [current, setCurrent] = useState(startStep);
  const [furthest, setFurthest] = useState(startStep);
  const [solved, setSolved] = useState<ReadonlySet<number>>(() => new Set());
  const [finished, setFinished] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  const finishedRef = useRef(finished);
  finishedRef.current = finished;
  const firstRender = useRef(true);
  /** True once the learner has left the step this visit started on. */
  const moved = useRef(false);

  // Save on every step change (the first render is the resumed step: nothing new to save).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    moved.current = true;
    if (!finishedRef.current) void useTheoryStore.getState().saveStep(lesson.slug, current);
    heading.current?.focus();
  }, [current, lesson.slug]);

  // Save on exit (✕, a shortcut or any route change). A never-started lesson
  // opened and left at once writes nothing, so its card doesn't turn "Đang học".
  useEffect(
    () => () => {
      if (!moved.current && !useTheoryStore.getState().progress[lesson.slug]) return;
      if (!finishedRef.current) void useTheoryStore.getState().saveStep(lesson.slug, currentRef.current);
    },
    [lesson.slug],
  );

  const step = steps[current];
  const last = current === steps.length - 1;
  const canNext = step.type === 'explain' || solved.has(current);
  const canBack = current > 0;

  const nextButton = useRef<HTMLButtonElement>(null);
  /** A solved exercise hands focus to Tiếp, so Enter moves on even after a click. */
  const markSolved = () => setSolved((s) => new Set(s).add(current));
  useEffect(() => {
    if (solved.size > 0) nextButton.current?.focus();
  }, [solved]);

  const next = () => {
    if (!canNext) return;
    if (current < furthest) {
      setCurrent(furthest);
      return;
    }
    if (last) {
      finishedRef.current = true;
      setFinished(true);
      void useTheoryStore.getState().markDone(lesson.slug);
      return;
    }
    setCurrent(current + 1);
    setFurthest(current + 1);
  };
  const back = () => {
    if (canBack) setCurrent(backTarget(steps, current));
  };

  const keys = useRef({ next, back });
  keys.current = { next, back };
  useEffect(() => {
    if (finished) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key === 'Enter' && !isFormControl(e.target, true)) {
        e.preventDefault();
        keys.current.next();
      } else if (e.key === 'ArrowLeft' && !isFormControl(e.target, false)) {
        e.preventDefault();
        keys.current.back();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished]);

  const again = () => {
    finishedRef.current = false;
    setFinished(false);
    setSolved(new Set());
    setFurthest(0);
    setCurrent(0);
    void useTheoryStore.getState().saveStep(lesson.slug, 0);
  };

  if (finished) {
    return (
      <div className="lesson stack">
        <LessonStepper current={steps.length} total={steps.length} done />
        <LessonDone lesson={lesson} onAgain={again} />
      </div>
    );
  }

  const already = solved.has(current);
  const shift = stepShift(step, chart);
  let body = null;
  switch (step.type) {
    case 'explain':
      body = step.notes ? <LessonStaff notes={step.notes} showNames={step.showNames ?? true} shift={shift} spelling={step.spelling} hearable /> : null;
      break;
    case 'choose':
      body = (
        <>
          {step.notes && <LessonStaff notes={step.notes} showNames={step.showNames ?? false} shift={shift} spelling={step.spelling} />}
          <ChoiceQuestion
            options={step.options.map((o) => optionLabel(t, (m) => name(m, step.spelling), o))}
            answer={step.answer}
            why={t(step.whyKey)}
            initiallySolved={already}
            onCorrect={markSolved}
          />
        </>
      );
      break;
    case 'play':
      body = <PlayStep step={step} chart={chart} completed={already} onComplete={markSolved} />;
      break;
    case 'listen':
      body = <ListenStep step={step} chart={chart} completed={already} onComplete={markSolved} />;
      break;
    case 'tap':
      body = <TapStep step={step} completed={already} onComplete={markSolved} />;
      break;
  }

  return (
    <div className="lesson stack" data-testid="lesson-player" data-step={current} data-step-type={step.type}>
      <LessonStepper current={current} total={steps.length} />
      <p className="type-label muted">
        {t(`lesson.kind.${step.type}`)}
        {SEPARATOR}
        {t('lesson.stepper.label', { n: current + 1, m: steps.length })}
      </p>
      <h2 className="type-body-lg lesson__prompt" tabIndex={-1} ref={heading} data-testid="lesson-prompt">
        {t(promptKeyOf(step))}
      </h2>
      <div key={current} className="stack">
        {body}
      </div>
      <div className="row lesson__nav">
        {canBack && (
          <button type="button" className="button button--secondary" onClick={back} aria-keyshortcuts="ArrowLeft" data-testid="lesson-back">
            {t('lesson.back')}
          </button>
        )}
        <button
          type="button"
          className="button button--primary"
          ref={nextButton}
          onClick={next}
          disabled={!canNext}
          aria-keyshortcuts="Enter"
          data-testid="lesson-next"
        >
          {last && current >= furthest ? t('lesson.finish') : t('lesson.next')}
        </button>
      </div>
      <p className="type-caption muted">{t('lesson.keys')}</p>
    </div>
  );
}
