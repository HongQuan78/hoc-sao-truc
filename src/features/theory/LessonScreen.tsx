import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { Placeholder, TopBar } from '../../ui';

export function LessonScreen({ params }: { params: Record<string, string> }) {
  const t = useT();
  return (
    <>
      <TopBar href={hrefs.theory()} label={t('nav.exitLesson')} variant="close" />
      <Placeholder title={t('theory.lesson.title')} blurb={t('theory.lesson.blurb', { slug: params.slug ?? '' })} />
    </>
  );
}
