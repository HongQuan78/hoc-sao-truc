import { useEffect, useId, useRef, useState } from 'react';
import { loadLessons } from '../../app/content/lessons';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { useTheoryStore } from '../../app/stores/theory-store';
import { backTarget, continueSuggestion, stepShift } from '../../core/lessons';
import { starterScoreId, type FingeringChart, type Lesson, type LessonStep } from '../../core/schemas';
import { ArrowRightIcon, BackIcon, Button, ButtonLink, CheckIcon, ChevronIcon, FEEDBACK_STYLE, PlayIcon } from '../../ui';
import { ChoiceQuestion } from './ChoiceQuestion';
import { isFormControl } from './keys';
import { LessonBar } from './LessonBar';
import { LessonStaff, useNoteName } from './LessonStaff';
import { ListenStep } from './ListenStep';
import { optionLabel } from './options';
import { PlayStep } from './PlayStep';
import { STEP_ICON } from './step-kind';
import { TapStep } from './TapStep';

export type LessonPlayerProps = {
  lesson: Lesson;
  chart: FingeringChart | null;
  /** Where this visit starts (the saved step, or 0). */
  startStep: number;
};

function promptKeyOf(step: LessonStep): string {
  return step.type === 'explain' ? step.textKey : step.promptKey;
}

/** How many answer keys a step offers (`1`–`n`), for the footer hint. */
function answerCountOf(step: LessonStep): number {
  return step.type === 'choose' || step.type === 'listen' ? step.options.length : 0;
}

/** The suggested next lesson once this one is done (the store may not have the ✓ yet). */
function useNextLesson(lesson: Lesson): Lesson | null {
  const progress = useTheoryStore((s) => s.progress);
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadLessons().then(({ lessons: list }) => {
      if (live) setLessons(list);
    });
    return () => {
      live = false;
    };
  }, []);
  if (!lessons) return null;
  const own = progress[lesson.slug];
  const withDone = { ...progress, [lesson.slug]: { lessonId: lesson.slug, currentStep: own?.currentStep ?? 0, updatedAt: own?.updatedAt ?? 0, done: true } };
  const next = continueSuggestion(lessons, withDone);
  return next && next.lesson.slug !== lesson.slug ? next.lesson : null;
}

/** The done card: no points or badges, a quiet ✓, a link into practice and the next lesson. */
function LessonDone({ lesson, onAgain }: { lesson: Lesson; onAgain: () => void }) {
  const t = useT();
  const songId = lesson.practiceSong ? starterScoreId(lesson.practiceSong) : null;
  const songTitle = useLibraryStore((s) => (songId ? s.scores.find((x) => x.id === songId)?.title : undefined));
  const next = useNextLesson(lesson);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="lesson-done" data-testid="lesson-done">
      <span className="lesson-done__icon" aria-hidden="true">
        {FEEDBACK_STYLE.correct.glyph}
      </span>
      <h2 className="lesson-done__title" tabIndex={-1} ref={heading}>
        {t('lesson.done.title')}
      </h2>
      <p className="lesson-done__summary">{t(lesson.summaryKey)}</p>
      <ul className="lesson-done__tags">
        <li>
          <CheckIcon aria-hidden="true" />
          {t('lesson.done.steps', { n: lesson.steps.length, m: lesson.steps.length })}
        </li>
        <li>{t('lesson.bar.minutes', { minutes: lesson.minutes })}</li>
      </ul>
      <div className="lesson-done__actions">
        {songId && songTitle && (
          <ButtonLink href={hrefs.song(songId)} variant="primary-lg" icon={<PlayIcon />} data-testid="lesson-practice-link">
            {t('lesson.done.practice', { song: songTitle })}
          </ButtonLink>
        )}
        <div className="lesson-done__row">
          <ButtonLink href={hrefs.theory()} variant="secondary">
            {t('lesson.done.back')}
          </ButtonLink>
          <Button variant="ghost" onClick={onAgain}>
            {t('lesson.done.again')}
          </Button>
        </div>
      </div>
      {next && (
        <a className="lesson-done__next" href={hrefs.lesson(next.slug)} data-testid="lesson-next-tile" data-slug={next.slug}>
          <span className="lesson-done__next-icon" aria-hidden="true">
            <ArrowRightIcon />
          </span>
          <span className="lesson-done__next-text">
            <small>
              {t('lesson.done.next', {
                chapter: t(`theory.chapter.${next.chapter}`),
                meta: t('theory.card.meta', { n: next.order, minutes: next.minutes }),
              })}
            </small>
            <b>{t(next.titleKey)}</b>
          </span>
          <ChevronIcon className="lesson-done__next-chevron" aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

/**
 * The lesson player (EXPERIENCE.md → Lesson stepper; key-lesson mock): the
 * lesson bar, the step in a centred column, and the footer bar ("Xem lại giải
 * thích" left, the key hints, "Tiếp" right). "Tiếp" moves forward, `←` goes
 * back to the nearest explanation step and "Tiếp" then returns to the
 * furthest step reached (kept in memory only). The current step is saved on
 * every step change and when the lesson is left (✕ or any navigation).
 */
export function LessonPlayer({ lesson, chart, startStep }: LessonPlayerProps) {
  const t = useT();
  const name = useNoteName();
  const steps = lesson.steps;
  const [current, setCurrent] = useState(startStep);
  const [furthest, setFurthest] = useState(startStep);
  const [solved, setSolved] = useState<ReadonlySet<number>>(() => new Set());
  const [finished, setFinished] = useState(false);
  /** The option picked on each answered choose step (in memory), so a revisit shows the same answer. */
  const [picks, setPicks] = useState<ReadonlyMap<number, number>>(() => new Map());
  const heading = useRef<HTMLHeadingElement>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  const finishedRef = useRef(finished);
  finishedRef.current = finished;
  const firstRender = useRef(true);
  /** True once the learner has left the step this visit started on. */
  const moved = useRef(false);
  const reasonId = useId();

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
  /** An answered exercise hands focus to Tiếp, so Enter moves on even after a click. */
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
    setPicks(new Map());
    setFurthest(0);
    setCurrent(0);
    void useTheoryStore.getState().saveStep(lesson.slug, 0);
  };

  if (finished) {
    return (
      <>
        <LessonBar lesson={lesson} current={steps.length} done />
        <div className="lesson__body">
          <div className="lesson__column">
            <LessonDone lesson={lesson} onAgain={again} />
          </div>
        </div>
      </>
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
          {step.notes && (
            // Once answered, the staff reveals the names.
            <LessonStaff notes={step.notes} showNames={(step.showNames ?? false) || already} shift={shift} spelling={step.spelling} />
          )}
          <ChoiceQuestion
            options={step.options.map((o) => optionLabel(t, (m) => name(m, step.spelling), o))}
            answer={step.answer}
            why={t(step.whyKey)}
            initiallySolved={already}
            initialPick={picks.get(current) ?? null}
            onAnswered={(_correct, pick) => {
              setPicks((m) => new Map(m).set(current, pick));
              markSolved();
            }}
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

  const KindIcon = STEP_ICON[step.type];
  const answers = answerCountOf(step);
  const hints = [
    answers > 0 ? t('lesson.hint.answer', { n: answers }) : null,
    step.type === 'tap' ? t('lesson.hint.tap') : null,
    canBack ? t('lesson.hint.back') : null,
    t('lesson.hint.next'),
  ].filter((h): h is string => h !== null);

  return (
    <div className="lesson" data-testid="lesson-player" data-step={current} data-step-type={step.type}>
      <LessonBar lesson={lesson} current={current} />
      <div className="lesson__body">
        <div className="lesson__column">
          <span className="lesson__kind">
            <KindIcon aria-hidden="true" />
            {t(`lesson.kind.${step.type}`)}
          </span>
          <h2 className="lesson__prompt" tabIndex={-1} ref={heading} data-testid="lesson-prompt">
            {t(promptKeyOf(step))}
          </h2>
          <div key={current} className="lesson__step">
            {body}
          </div>
        </div>
      </div>
      <div className="lesson-foot">
        <div className="lesson-foot__inner">
          <div className="lesson-foot__start">
            {canBack && (
              <Button variant="ghost" icon={<BackIcon />} onClick={back} aria-keyshortcuts="ArrowLeft" data-testid="lesson-back">
                {t('lesson.back')}
              </Button>
            )}
          </div>
          <p className="lesson-foot__hints kbd-hint" data-testid="lesson-hints">
            {hints.join(' · ')}
          </p>
          <div className="lesson-foot__end">
            {!canNext && (
              <span id={reasonId} className="lesson-foot__reason" data-testid="lesson-next-reason">
                {t(`lesson.nextReason.${step.type}`)}
              </span>
            )}
            <button
              type="button"
              className="button button--primary button--primary-lg"
              ref={nextButton}
              onClick={next}
              disabled={!canNext}
              aria-describedby={canNext ? undefined : reasonId}
              aria-keyshortcuts="Enter"
              data-testid="lesson-next"
            >
              {last && current >= furthest ? t('lesson.finish') : t('lesson.next')}
              <ArrowRightIcon aria-hidden="true" />
            </button>
            <span className="kbd kbd-hint lesson-foot__kbd" aria-hidden="true">
              {t('lesson.kbd.enter')}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
