import { useEffect, useState } from 'react';
import { loadLessons } from '../../app/content/lessons';
import { recordErrorCode } from '../../app/error-boundary/diagnostics';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useStorageStore } from '../../app/stores/storage-store';
import { useTheoryStore } from '../../app/stores/theory-store';
import { CHAPTERS, continueSuggestion, type ChapterId } from '../../core/lessons';
import type { Lesson, LessonProgress } from '../../core/schemas';
import { NoteBadge } from '../../ui';
import { LessonStepper } from './LessonStepper';

/** "Đang học · bước n/m" or ✓, or nothing for an untouched lesson. */
function LessonStatus({ lesson, progress }: { lesson: Lesson; progress: LessonProgress | undefined }) {
  const t = useT();
  if (progress?.done) return <NoteBadge kind="correct" word={t('theory.card.done')} />;
  if (!progress) return null;
  const n = Math.min(progress.currentStep + 1, lesson.steps.length);
  return (
    <p className="type-caption lesson-card__progress" data-testid="lesson-card-progress">
      {t('theory.card.inProgress', { n, m: lesson.steps.length })}
    </p>
  );
}

/** DESIGN.md → lesson-card: title, length, ✓ when done. Every lesson is open (no locking). */
function LessonCard({ lesson, progress }: { lesson: Lesson; progress: LessonProgress | undefined }) {
  const t = useT();
  return (
    <li className="lesson-card" data-testid="lesson-card" data-slug={lesson.slug} data-done={progress?.done ? 'true' : 'false'}>
      <a className="song-card__link type-title" href={hrefs.lesson(lesson.slug)}>
        {t(lesson.titleKey)}
      </a>
      <p className="type-caption muted">{t('theory.card.meta', { n: lesson.order, minutes: lesson.minutes })}</p>
      <LessonStatus lesson={lesson} progress={progress} />
    </li>
  );
}

/** The wide "Học tiếp" card, with stepper progress for a lesson in progress. */
function ContinueCard({ lessons, progress }: { lessons: readonly Lesson[]; progress: Record<string, LessonProgress> }) {
  const t = useT();
  const next = continueSuggestion(lessons, progress);
  if (!next) {
    return (
      <div className="card lesson-continue" data-testid="theory-continue" data-slug="">
        <p className="type-body-lg">{t('theory.continue.allDone')}</p>
      </div>
    );
  }
  const { lesson, step, inProgress } = next;
  return (
    <div className="card lesson-continue" data-testid="theory-continue" data-slug={lesson.slug}>
      <p className="type-label muted">{t('theory.continue.title')}</p>
      <p className="type-headline-md">
        {t(`theory.chapter.${lesson.chapter}`)}
        {SEPARATOR}
        {t('theory.card.meta', { n: lesson.order, minutes: lesson.minutes })}
      </p>
      <p className="type-title">{t(lesson.titleKey)}</p>
      {inProgress && (
        <>
          <LessonStepper current={step} total={lesson.steps.length} />
          <p className="type-caption">{t('theory.card.inProgress', { n: step + 1, m: lesson.steps.length })}</p>
        </>
      )}
      <div className="row">
        <a className="button button--primary" href={hrefs.lesson(lesson.slug)} data-testid="theory-continue-link">
          {t(inProgress ? 'theory.continue.resume' : 'theory.continue.start')}
        </a>
      </div>
    </div>
  );
}

const SEPARATOR = ' · ';

function Chapter({ id, lessons, progress }: { id: ChapterId; lessons: readonly Lesson[]; progress: Record<string, LessonProgress> }) {
  const t = useT();
  const allDone = lessons.length > 0 && lessons.every((l) => progress[l.slug]?.done);
  return (
    <section className="library__section" aria-labelledby={`chapter-${id}`} data-testid="theory-chapter" data-chapter={id}>
      <div className="row">
        <h2 id={`chapter-${id}`} className="type-headline-md">
          {t(`theory.chapter.${id}`)}
        </h2>
        {allDone && <NoteBadge kind="correct" word={t('theory.chapter.done')} />}
      </div>
      {lessons.length > 0 && (
        <ul className="song-list">
          {lessons.map((l) => (
            <LessonCard key={l.slug} lesson={l} progress={progress[l.slug]} />
          ))}
        </ul>
      )}
      {(lessons.length === 0 || allDone) && <p className="type-body-md muted">{t('theory.chapter.empty')}</p>}
    </section>
  );
}

/**
 * Theory home (CAP-12): the "Học tiếp" card and the four chapters, each with
 * its lesson cards in suggested order. Real lessons only; an empty chapter
 * says more lessons are coming. No points, badges or locking.
 */
export function TheoryScreen() {
  const t = useT();
  const [lessons, setLessons] = useState<Lesson[] | null>(null);
  const db = useStorageStore((s) => s.db);
  const storageIssue = useStorageStore((s) => s.issue);
  const progress = useTheoryStore((s) => s.progress);
  const progressLoaded = useTheoryStore((s) => s.loaded);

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
  }, [db, storageIssue]);

  return (
    <section className="library theory" aria-labelledby="theory-title">
      <div className="library__header">
        <h1 id="theory-title" className="type-headline-lg">
          {t('theory.title')}
        </h1>
        <p className="type-body-md muted">{t('theory.blurb')}</p>
      </div>
      {!lessons || !progressLoaded ? (
        <p className="type-body-md">{t('theory.loading')}</p>
      ) : (
        <>
          <ContinueCard lessons={lessons} progress={progress} />
          {CHAPTERS.map((id) => (
            <Chapter key={id} id={id} lessons={lessons.filter((l) => l.chapter === id)} progress={progress} />
          ))}
        </>
      )}
    </section>
  );
}
