import { useEffect, useState } from 'react';
import { loadLessons } from '../../app/content/lessons';
import { recordErrorCode } from '../../app/error-boundary/diagnostics';
import { lessonForTopic, type Topic } from '../../core/lessons';
import type { Lesson } from '../../core/schemas';

/**
 * "Học thêm" (story 14, AD-9): the lesson a topic resolves to — the first
 * declaring lesson in suggested order. Null while the (cached) lesson load is
 * pending, when it failed, or when no lesson declares the topic: the caller
 * then shows no link. Load errors are recorded as `content.schema`.
 */
export function useLearnMore(topic: Topic | null): Lesson | null {
  const [lessons, setLessons] = useState<readonly Lesson[] | null>(null);

  useEffect(() => {
    if (!topic) return;
    let live = true;
    loadLessons().then(
      ({ lessons: list, errors }) => {
        for (const e of errors) recordErrorCode(e.code);
        if (live) setLessons(list);
      },
      () => recordErrorCode('content.schema'),
    );
    return () => {
      live = false;
    };
  }, [topic]);

  return topic && lessons ? lessonForTopic(lessons, topic) : null;
}
