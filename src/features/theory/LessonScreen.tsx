import { useEffect, useMemo, useState } from 'react';
import { lessonBySlug } from '../../app/content/lessons';
import { loadChart } from '../../app/content/fingering';
import { recordErrorCode } from '../../app/error-boundary/diagnostics';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useActiveProfile, useProfileStore } from '../../app/stores/profile-store';
import { usePwaStore } from '../../app/stores/pwa-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { useTheoryStore } from '../../app/stores/theory-store';
import { lessonAudio } from '../../app/theory/lesson-audio';
import type { AppError } from '../../core/errors';
import type { Lesson } from '../../core/schemas';
import { ButtonLink, Skeleton, TheoryIcon, useDelayedVisibility } from '../../ui';
import { LessonBar } from './LessonBar';
import { LessonPlayer } from './LessonPlayer';

type Loaded = { slug: string; lesson: Lesson | null; error: AppError | null };

/**
 * Lesson surface (CAP-12; key-lesson mock, focus layout): the lesson bar, a
 * centred body column and the footer bar. ✕ exits to Theory home (progress is saved on the
 * way out, no confirmation). Lessons use the active flute, so fingering and
 * Thổi thử targets match the flute in the learner's hands. The update banner
 * is suppressed while a lesson is open (AD-15).
 */
export function LessonScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  const slug = params.slug ?? '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const ready = useStorageStore((s) => s.ready);
  const storageIssue = useStorageStore((s) => s.issue);
  const progressLoaded = useTheoryStore((s) => s.loaded);
  // The active flute decides play steps (mic vs choose) when they mount, so wait for it too.
  const profilesLoaded = useProfileStore((s) => s.loaded);
  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const fluteLoaded = profilesLoaded && settingsLoaded;
  const profile = useActiveProfile();
  const tong = profile?.tong;
  const holes = profile?.holes;
  const chart = useMemo(() => {
    if (!tong || !holes) return null;
    const r = loadChart(tong, holes);
    return r.ok ? r.value : null;
  }, [tong, holes]);

  useEffect(() => {
    usePwaStore.getState().setLessonActive(true);
    return () => {
      usePwaStore.getState().setLessonActive(false);
      lessonAudio.release();
    };
  }, []);

  useEffect(() => {
    void useTheoryStore.getState().load();
  }, [ready, storageIssue]);

  useEffect(() => {
    let live = true;
    void lessonBySlug(slug).then((r) => {
      if (!live) return;
      if (!r.ok) recordErrorCode(r.error.code);
      setLoaded({ slug, lesson: r.ok ? r.value : null, error: r.ok ? null : r.error });
    });
    return () => {
      live = false;
    };
  }, [slug]);

  const current = loaded?.slug === slug ? loaded : null;
  const loading = !current || (current.lesson !== null && !(progressLoaded && fluteLoaded));
  const showSkeleton = useDelayedVisibility(loading);
  let content;
  if (loading) {
    content = (
      <>
        <LessonBar />
        <div className="lesson__body" aria-busy="true">
          {showSkeleton && (
            <div className="lesson__column lesson__skeleton" aria-hidden="true" data-testid="lesson-skeleton">
              <Skeleton width="120px" height="28px" radius="var(--rounded-md)" />
              <Skeleton width="min(520px, 80%)" height="26px" />
              <Skeleton height="160px" radius="var(--rounded-xl)" />
              <Skeleton width="90%" height="14px" />
              <Skeleton width="75%" height="14px" />
              <Skeleton width="60%" height="14px" />
            </div>
          )}
        </div>
      </>
    );
  } else if (!current.lesson) {
    content = (
      <>
        <LessonBar />
        <div className="lesson__body">
          <div className="lesson__column">
            <div className="lesson-empty" data-testid="lesson-not-found" data-code={current.error?.code ?? ''}>
              <span className="lesson-empty__icon" aria-hidden="true">
                <TheoryIcon />
              </span>
              <h1 className="lesson-empty__title">{t('lesson.notFound.title')}</h1>
              <p className="lesson-empty__body">{t('lesson.notFound.body')}</p>
              <ButtonLink href={hrefs.theory()} variant="primary">
                {t('lesson.notFound.link')}
              </ButtonLink>
            </div>
          </div>
        </div>
      </>
    );
  } else {
    const lesson = current.lesson;
    content = <LessonPlayer key={lesson.slug} lesson={lesson} chart={chart} startStep={useTheoryStore.getState().resumeStep(lesson)} />;
  }

  return <section className="lesson-screen">{content}</section>;
}
