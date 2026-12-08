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
import { BackLink } from '../../ui';
import { LessonPlayer } from './LessonPlayer';

type Loaded = { slug: string; lesson: Lesson | null; error: AppError | null };

/**
 * Lesson surface (CAP-12): ✕ exits to Theory home (progress is saved on the
 * way out, no confirmation). Lessons use the active flute, so fingering and
 * Thổi thử targets match the flute in the learner's hands. The update banner
 * is suppressed while a lesson is open (AD-15).
 */
export function LessonScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  const slug = params.slug ?? '';
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const db = useStorageStore((s) => s.db);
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
  }, [db, storageIssue]);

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
  let body;
  if (!current || (current.lesson && !(progressLoaded && fluteLoaded))) {
    body = <p className="type-body-md">{t('lesson.loading')}</p>;
  } else if (!current.lesson) {
    body = (
      <div className="card" data-testid="lesson-not-found" data-code={current.error?.code ?? ''}>
        <h1 className="type-headline-md">{t('lesson.notFound.title')}</h1>
        <p className="type-body-md">{t('lesson.notFound.body')}</p>
        <div className="row">
          <a className="button button--primary" href={hrefs.theory()}>
            {t('lesson.notFound.link')}
          </a>
        </div>
      </div>
    );
  } else {
    const lesson = current.lesson;
    body = (
      <>
        <h1 className="type-headline-lg">{t(lesson.titleKey)}</h1>
        <LessonPlayer key={lesson.slug} lesson={lesson} chart={chart} startStep={useTheoryStore.getState().resumeStep(lesson)} />
      </>
    );
  }

  return (
    <>
      <BackLink href={hrefs.theory()} label={t('nav.exitLesson')} variant="close" />
      <section className="lesson-screen">
        {body}
      </section>
    </>
  );
}
