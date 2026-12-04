import { describe, expect, it } from 'vitest';
import type { FingeringChart, Lesson, LessonProgress, LessonStep } from '../schemas';
import { backTarget, continueSuggestion, lessonForTopic, octaveShift, playable, playbackMidi, resumeStep, stepShift, stepSoundingNotes } from './index';

const chart = (midis: number[]): FingeringChart => ({
  schemaVersion: 1,
  tong: 'D',
  holes: 6,
  entries: midis.map((midi) => ({ midi, holes: Array(6).fill('open'), register: 'base', nameKey: 'fingering.name.all' })),
});

const sáoRê = chart([74, 75, 76, 77, 78, 79, 81, 83, 86, 88, 89, 91]);

const lesson = (slug: string, chapter: Lesson['chapter'], order: number, n = 4): Lesson => ({
  schemaVersion: 1,
  slug,
  chapter,
  order,
  minutes: 3,
  titleKey: 'lesson.x.title',
  summaryKey: 'lesson.x.summary',
  topics: ['staff.notes'],
  steps: Array.from({ length: n }, () => ({ type: 'explain', textKey: 'lesson.x.intro' }) as LessonStep),
});

const progress = (lessonId: string, currentStep: number, done = false, updatedAt = 1): LessonProgress => ({ lessonId, currentStep, done, updatedAt });

describe('octave fold, one shift per step (story 12 decision)', () => {
  it('moves every note of a step by the same smallest octave shift', () => {
    expect(octaveShift([64, 65, 67], sáoRê)).toBe(12); // Mi Fa Sol → E5 F5 G5
    expect(octaveShift([64], sáoRê)).toBe(12);
    expect(octaveShift([76, 77], sáoRê)).toBe(0); // already on the chart
    expect(octaveShift([], sáoRê)).toBe(0);
  });

  it('keeps melodic order: a step never splits across octaves', () => {
    // Low G (67) is on this chart but E4 (64) is not: the whole step moves up.
    const low = chart([67, 69, 71, 72, 74, 76, 77, 79, 81, 83]);
    expect(octaveShift([64, 67], low)).toBe(12);
    expect(octaveShift([67], low)).toBe(0);
  });

  it('needs two octaves when one is not enough', () => {
    const high = chart([84, 86, 88, 89, 91]);
    expect(octaveShift([64, 65, 67], high)).toBe(24);
  });

  it('is null when no single shift fits, or there is no chart', () => {
    expect(octaveShift([72], sáoRê)).toBeNull(); // no C in this chart
    expect(octaveShift([64], null)).toBeNull();
    expect(octaveShift([64, 91 - 12 * 2], chart([76, 91]))).toBeNull();
    expect(playable([64, 65], sáoRê)).toBe(true);
    expect(playable([64, 72], sáoRê)).toBe(false);
  });

  it('plays back the shifted note, else the written note an octave up', () => {
    expect(playbackMidi(64, 12)).toBe(76);
    expect(playbackMidi(64, 24)).toBe(88);
    expect(playbackMidi(64, null)).toBe(76);
  });

  it('a step shares one shift across its sounding notes', () => {
    const listen: LessonStep = { type: 'listen', promptKey: 'lesson.x.l', sound: [64, 67], notes: [64, 67], options: [{ labelKey: 'lesson.x.a' }, { labelKey: 'lesson.x.b' }], answer: 0, whyKey: 'lesson.x.w' };
    expect(stepShift(listen, sáoRê)).toBe(12);
    expect(stepShift({ type: 'explain', textKey: 'lesson.x.e' }, sáoRê)).toBe(0);
  });

  it('a listen rest (null) never counts as a sounding note', () => {
    const timed: LessonStep = {
      type: 'listen',
      promptKey: 'lesson.x.l',
      sound: [67, null, 67],
      beats: [1, 1, 1],
      notes: [67, 67],
      options: [{ labelKey: 'lesson.x.a' }, { labelKey: 'lesson.x.b' }],
      answer: 0,
      whyKey: 'lesson.x.w',
    };
    expect(stepSoundingNotes(timed)).toEqual([67, 67]);
    expect(stepShift(timed, sáoRê)).toBe(12);
  });
});

describe('Học tiếp', () => {
  const lessons = [lesson('b', 'rhythm', 1), lesson('a2', 'staff', 2), lesson('a1', 'staff', 1)];

  it('suggests the first lesson in suggested order on a first visit', () => {
    expect(continueSuggestion(lessons, {})).toEqual({ lesson: lessons[2], step: 0, inProgress: false });
  });

  it('resumes the most recently touched unfinished lesson at its step', () => {
    const p = { a1: progress('a1', 1, false, 5), b: progress('b', 3, false, 9) };
    expect(continueSuggestion(lessons, p)).toMatchObject({ lesson: { slug: 'b' }, step: 3, inProgress: true });
  });

  it('skips finished lessons and is null when all are done', () => {
    expect(continueSuggestion(lessons, { a1: progress('a1', 0, true) })).toMatchObject({ lesson: { slug: 'a2' }, inProgress: false });
    const all = Object.fromEntries(lessons.map((l) => [l.slug, progress(l.slug, 0, true)]));
    expect(continueSuggestion(lessons, all)).toBeNull();
  });

  it('resumeStep clamps to the lesson and restarts a finished lesson', () => {
    const l = lesson('a1', 'staff', 1, 6);
    expect(resumeStep(l, progress('a1', 2))).toBe(2);
    expect(resumeStep(l, progress('a1', 40))).toBe(5);
    expect(resumeStep(l, progress('a1', 3, true))).toBe(0);
    expect(resumeStep(l, undefined)).toBe(0);
  });
});

describe('backTarget', () => {
  const steps: LessonStep[] = [
    { type: 'explain', textKey: 'lesson.x.a' },
    { type: 'choose', promptKey: 'lesson.x.b', options: [{ note: 64 }, { note: 65 }], answer: 0, whyKey: 'lesson.x.c' },
    { type: 'explain', textKey: 'lesson.x.d' },
    { type: 'play', promptKey: 'lesson.x.e', targets: [64], fallbackChoices: [64, 65] },
    { type: 'play', promptKey: 'lesson.x.f', targets: [64], fallbackChoices: [64, 65] },
  ];
  it('goes to the nearest earlier explain step', () => {
    expect(backTarget(steps, 4)).toBe(2);
    expect(backTarget(steps, 3)).toBe(2);
    expect(backTarget(steps, 2)).toBe(0);
    expect(backTarget(steps, 1)).toBe(0);
  });
});

describe('lessonForTopic ("Học thêm", story 14)', () => {
  it('resolves a topic to the first declaring lesson in suggested order, whatever the input order', () => {
    const a = { ...lesson('b-later', 'staff', 2), topics: ['staff.notes' as const] };
    const b = { ...lesson('a-first', 'staff', 1), topics: ['staff.basics' as const, 'staff.notes' as const] };
    const c = { ...lesson('rhythm', 'rhythm', 1), topics: ['rhythm.counting' as const] };
    expect(lessonForTopic([c, a, b], 'staff.notes')?.slug).toBe('a-first');
    expect(lessonForTopic([c, a, b], 'rhythm.counting')?.slug).toBe('rhythm');
    expect(lessonForTopic([c, a, b], 'keys.tong')).toBeNull();
  });
});
