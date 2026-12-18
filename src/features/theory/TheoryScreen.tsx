import { useEffect, useState } from 'react';
import { loadLessons } from '../../app/content/lessons';
import { recordErrorCode } from '../../app/error-boundary/diagnostics';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useStorageStore } from '../../app/stores/storage-store';
import { useTheoryStore } from '../../app/stores/theory-store';
import { CHAPTERS, continueSuggestion, type ChapterId } from '../../core/lessons';
import type { Lesson, LessonProgress } from '../../core/schemas';
import {
  ArrowRightIcon,
  ButtonLink,
  CheckIcon,
  FEEDBACK_STYLE,
  FluteIcon,
  LibraryIcon,
  MetronomeIcon,
  PlayIcon,
  Skeleton,
  TheoryIcon,
  TunerIcon,
  useDelayedVisibility,
} from '../../ui';
import { LessonStaff } from './LessonStaff';
import { LessonStepper } from './LessonStepper';
import { exerciseTypesOf, lessonNotesOf, STEP_ICON } from './step-kind';

type Progress = Readonly<Record<string, LessonProgress>>;

/** The chapter glyph tiles (DESIGN.md → lesson-card: staff, note value, key, flute). */
const CHAPTER_ICON: Record<ChapterId, typeof TheoryIcon> = {
  staff: TheoryIcon,
  rhythm: MetronomeIcon,
  keys: TunerIcon,
  technique: FluteIcon,
};

/** The exercise types of a lesson as small icons, each named for screen readers. */
function ExerciseTypes({ lesson }: { lesson: Lesson }) {
  const t = useT();
  return (
    <span className="theory-row__types" data-testid="lesson-card-types">
      {exerciseTypesOf(lesson.steps).map((type) => {
        const Icon = STEP_ICON[type];
        const label = t(`lesson.kind.${type}`);
        return (
          <span key={type} className="theory-row__type" title={label} data-type={type}>
            <Icon />
            <span className="visually-hidden">{label}</span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * One lesson row inside its chapter card: a status disc (✓ done, half ring in
 * progress, the order number otherwise), the title, a meta line and the
 * exercise-type icons. The whole row is one link; every lesson is open.
 */
function LessonRow({ lesson, progress, current }: { lesson: Lesson; progress: LessonProgress | undefined; current: boolean }) {
  const t = useT();
  const done = progress?.done === true;
  const inProgress = !done && progress !== undefined;
  const state = done ? 'done' : inProgress ? 'progress' : 'todo';
  return (
    <li
      className="theory-row"
      data-state={state}
      data-current={current ? 'true' : 'false'}
      data-testid="lesson-card"
      data-slug={lesson.slug}
      data-done={done ? 'true' : 'false'}
    >
      <span className="theory-row__disc" data-state={state} aria-hidden="true">
        {done ? FEEDBACK_STYLE.correct.glyph : <span>{lesson.order}</span>}
      </span>
      <a className="theory-row__link" href={hrefs.lesson(lesson.slug)}>
        {t(lesson.titleKey)}
      </a>
      <span className="theory-row__meta">
        {done ? (
          <span>{t('theory.card.doneMeta', { minutes: lesson.minutes })}</span>
        ) : inProgress ? (
          <span data-testid="lesson-card-progress">
            {t('theory.card.inProgress', { n: Math.min(progress.currentStep + 1, lesson.steps.length), m: lesson.steps.length })}
          </span>
        ) : (
          <span>{t('theory.card.meta', { n: lesson.order, minutes: lesson.minutes })}</span>
        )}
        <ExerciseTypes lesson={lesson} />
      </span>
    </li>
  );
}

function ChapterCard({ id, lessons, progress, currentSlug }: { id: ChapterId; lessons: readonly Lesson[]; progress: Progress; currentSlug: string | null }) {
  const t = useT();
  const doneCount = lessons.filter((l) => progress[l.slug]?.done).length;
  const allDone = lessons.length > 0 && doneCount === lessons.length;
  const Icon = allDone ? CheckIcon : CHAPTER_ICON[id];
  const pct = lessons.length === 0 ? 0 : (doneCount / lessons.length) * 100;
  return (
    <section
      className="theory-chapter"
      data-done={allDone ? 'true' : 'false'}
      aria-labelledby={`chapter-${id}`}
      data-testid="theory-chapter"
      data-chapter={id}
    >
      <div className="theory-chapter__head">
        <span className="theory-chapter__icon" aria-hidden="true">
          <Icon />
        </span>
        <div className="theory-chapter__heading">
          <h3 id={`chapter-${id}`} className="theory-chapter__title">
            {t(`theory.chapter.${id}`)}
          </h3>
          <p className="theory-chapter__count" data-testid="theory-chapter-count">
            {allDone ? t('theory.chapter.done') : t('theory.chapter.progress', { n: doneCount, m: lessons.length })}
          </p>
        </div>
      </div>
      <div className="theory-chapter__bar" aria-hidden="true">
        <span style={{ width: `${pct}%` }} />
      </div>
      {lessons.length > 0 && (
        <ul className="theory-chapter__rows">
          {lessons.map((l) => (
            <LessonRow key={l.slug} lesson={l} progress={progress[l.slug]} current={l.slug === currentSlug} />
          ))}
        </ul>
      )}
      {(lessons.length === 0 || allDone) && <p className="theory-chapter__foot">{t('theory.chapter.empty')}</p>}
    </section>
  );
}

/**
 * The "Học tiếp" hero: first visit ("Bắt đầu ở đây"), a lesson in progress
 * (stepper preview + "Học tiếp"), the next lesson in order, or every lesson
 * done (a soft link to Bài nhạc). The title is the largest text on it.
 */
function ContinueHero({ lessons, progress }: { lessons: readonly Lesson[]; progress: Progress }) {
  const t = useT();
  const next = continueSuggestion(lessons, progress);
  if (!next) {
    return (
      <div className="theory-hero theory-hero--single" data-state="allDone" data-testid="theory-continue" data-slug="">
        <div className="theory-hero__text">
          <span className="theory-hero__kicker">
            <CheckIcon />
            {t('theory.allDone.kicker', { n: lessons.length, m: lessons.length })}
          </span>
          <h2 className="theory-hero__title">{t('theory.allDone.title')}</h2>
          <p className="theory-hero__meta">{t('theory.chapter.empty')}</p>
          <div className="theory-hero__actions">
            <ButtonLink href={hrefs.library()} variant="secondary" icon={<LibraryIcon />}>
              {t('theory.allDone.library')}
            </ButtonLink>
          </div>
        </div>
      </div>
    );
  }
  const { lesson, step, inProgress } = next;
  const firstVisit = !lessons.some((l) => progress[l.slug]);
  const notes = lessonNotesOf(lesson.steps);
  const kicker = firstVisit ? t('theory.hero.start') : t('theory.continue.title');
  return (
    <div
      className={notes.length > 0 ? 'theory-hero' : 'theory-hero theory-hero--single'}
      data-state={inProgress ? 'progress' : firstVisit ? 'first' : 'next'}
      data-testid="theory-continue"
      data-slug={lesson.slug}
    >
      <div className="theory-hero__text">
        <span className="theory-hero__kicker">
          {inProgress ? <PlayIcon /> : <ArrowRightIcon />}
          {kicker}
        </span>
        <h2 className="theory-hero__title">{t(lesson.titleKey)}</h2>
        <p className="theory-hero__meta">
          {t('theory.hero.meta', {
            chapter: t(`theory.chapter.${lesson.chapter}`),
            meta: t('theory.card.meta', { n: lesson.order, minutes: lesson.minutes }),
          })}
        </p>
        {inProgress && (
          <>
            <div className="theory-hero__stepper">
              <LessonStepper steps={lesson.steps} current={step} />
            </div>
            <p className="theory-hero__status">
              {t('theory.hero.status', {
                progress: t('theory.card.inProgress', { n: step + 1, m: lesson.steps.length }),
                kind: t(`lesson.kind.${lesson.steps[step].type}`),
              })}
            </p>
          </>
        )}
        <div className="theory-hero__actions">
          <ButtonLink href={hrefs.lesson(lesson.slug)} variant="primary-lg" icon={<PlayIcon />} data-testid="theory-continue-link">
            {t(inProgress ? 'theory.continue.resume' : 'theory.continue.start')}
          </ButtonLink>
          {!inProgress && <span className="theory-hero__note">{t('theory.hero.open')}</span>}
        </div>
      </div>
      {notes.length > 0 && (
        <div className="theory-hero__art">
          <LessonStaff notes={notes} showNames shift={null} />
        </div>
      )}
    </div>
  );
}

/** Overall progress in the page header: "2 / 10 bài đã học" over one segment per lesson. */
function OverallProgress({ lessons, progress }: { lessons: readonly Lesson[]; progress: Progress }) {
  const t = useT();
  const done = lessons.filter((l) => progress[l.slug]?.done).length;
  return (
    <div className="theory__progress" data-testid="theory-progress">
      <p className="theory__progress-text">{t('theory.progress', { n: done, m: lessons.length })}</p>
      <div className="theory__progress-segs" aria-hidden="true">
        {CHAPTERS.flatMap((id) => lessons.filter((l) => l.chapter === id)).map((l) => {
          const p = progress[l.slug];
          return <span key={l.slug} data-state={p?.done ? 'done' : p ? 'progress' : 'todo'} />;
        })}
      </div>
    </div>
  );
}

/** Loading: the hero and four chapter cards in their final geometry. */
function TheorySkeleton() {
  return (
    <div className="theory__body" aria-hidden="true" data-testid="theory-skeleton">
      <div className="theory-hero theory-hero--skeleton">
        <div className="theory-hero__text">
          <Skeleton width="96px" height="14px" />
          <Skeleton width="min(360px, 70%)" height="26px" />
          <Skeleton width="min(260px, 50%)" height="14px" />
          <Skeleton width="140px" height="40px" radius="var(--rounded-md)" />
        </div>
      </div>
      <div className="theory__grid">
        {CHAPTERS.map((id) => (
          <div key={id} className="theory-chapter">
            <div className="theory-chapter__head">
              <Skeleton width="34px" height="34px" radius="var(--rounded-md)" />
              <div className="theory-chapter__heading">
                <Skeleton width="70%" height="15px" />
                <Skeleton width="45%" height="12px" />
              </div>
            </div>
            <Skeleton height="4px" />
            {[0, 1, 2].map((i) => (
              <div key={i} className="theory-row theory-row--skeleton">
                <Skeleton width="24px" height="24px" radius="var(--rounded-full)" />
                <div className="theory-chapter__heading">
                  <Skeleton width="80%" height="14px" />
                  <Skeleton width="50%" height="12px" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Theory home (CAP-12; key-theory mock): the page header with overall
 * progress, the "Học tiếp" hero, then the four chapter cards side by side,
 * each with its progress and its lessons as rows in suggested order. Real
 * lessons only; a finished chapter says more lessons are coming. No points,
 * badges or locking.
 */
export function TheoryScreen() {
  const t = useT();
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const storageReady = useStorageStore((s) => s.ready);
  const storageIssue = useStorageStore((s) => s.issue);
  const progress = useTheoryStore((s) => s.progress);
  const progressLoaded = useTheoryStore((s) => s.loaded);
  const ready = lessons !== null && progressLoaded;
  const showSkeleton = useDelayedVisibility(!ready);

  useEffect(() => {
    let live = true;
    void loadLessons().then(({ lessons: list, errors }) => {
      for (const e of errors) recordErrorCode(e.code);
      if (live) setLessons(list);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    void useTheoryStore.getState().load();
  }, [storageReady, storageIssue]);

  const suggestion = ready ? continueSuggestion(lessons, progress) : null;
  const currentSlug = suggestion?.inProgress ? suggestion.lesson.slug : null;

  return (
    <section className="theory" aria-labelledby="theory-title" aria-busy={!ready || undefined}>
      <header className="theory__head">
        <div className="theory__heading">
          <h1 id="theory-title" className="theory__title">
            {t('theory.title')}
          </h1>
          <p className="theory__lead">{t('theory.blurb')}</p>
        </div>
        {ready && !showSkeleton && <OverallProgress lessons={lessons} progress={progress} />}
      </header>
      {showSkeleton ? (
        <TheorySkeleton />
      ) : (
        ready && (
          <div className="theory__body">
            <ContinueHero lessons={lessons} progress={progress} />
            <div className="theory__section-head">
              <div className="theory__section-title">
                <h2>{t('theory.chapters')}</h2>
                <span className="theory__count">{CHAPTERS.length}</span>
              </div>
              <ul className="theory__legend" aria-label={t('theory.legend')}>
                {(['choose', 'play', 'tap', 'listen'] as const).map((type) => {
                  const Icon = STEP_ICON[type];
                  return (
                    <li key={type}>
                      <Icon aria-hidden="true" />
                      {t(`lesson.kind.${type}`)}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="theory__grid">
              {CHAPTERS.map((id) => (
                <ChapterCard key={id} id={id} lessons={lessons.filter((l) => l.chapter === id)} progress={progress} currentSlug={currentSlug} />
              ))}
            </div>
          </div>
        )
      )}
    </section>
  );
}
