/**
 * Pure Nhạc lý logic (AD-1, AD-9): suggested order, "Học tiếp", the stepper's
 * back/forward rule and the octave fold of `play` targets onto the active flute.
 */
import { fingeringFor } from '../music';
import type { FingeringChart, Lesson, LessonProgress, LessonStep } from '../schemas';
import { CHAPTERS, type Topic } from './topics';

export * from './topics';

/** Suggested order: chapter order, then `order`, then slug (stable). */
export function bySuggestedOrder(a: Lesson, b: Lesson): number {
  return CHAPTERS.indexOf(a.chapter) - CHAPTERS.indexOf(b.chapter) || a.order - b.order || a.slug.localeCompare(b.slug);
}

/** "Học thêm" (story 14, AD-9): the first lesson in suggested order that declares `topic`, or null. */
export function lessonForTopic(lessons: readonly Lesson[], topic: Topic): Lesson | null {
  return [...lessons].sort(bySuggestedOrder).find((l) => l.topics.includes(topic)) ?? null;
}

export type ContinueSuggestion = { lesson: Lesson; step: number; inProgress: boolean };

/**
 * The "Học tiếp" card: the most recently touched unfinished lesson (resuming
 * at its saved step), else the first unfinished lesson in suggested order,
 * else null when every lesson is done.
 */
export function continueSuggestion(lessons: readonly Lesson[], progress: Readonly<Record<string, LessonProgress>>): ContinueSuggestion | null {
  const sorted = [...lessons].sort(bySuggestedOrder);
  const open = sorted
    .map((lesson) => ({ lesson, p: progress[lesson.slug] }))
    .filter((x) => x.p && !x.p.done)
    .sort((a, b) => b.p!.updatedAt - a.p!.updatedAt)[0];
  if (open) return { lesson: open.lesson, step: resumeStep(open.lesson, open.p), inProgress: true };
  const next = sorted.find((l) => !progress[l.slug]?.done);
  return next ? { lesson: next, step: 0, inProgress: false } : null;
}

/** Where opening a lesson starts: the saved step of an unfinished lesson (clamped), else the first. */
export function resumeStep(lesson: Lesson, progress: LessonProgress | undefined): number {
  if (!progress || progress.done) return 0;
  return Math.min(Math.max(0, progress.currentStep), lesson.steps.length - 1);
}

/** `←` on a step: the nearest earlier explain step (the first step when none). */
export function backTarget(steps: readonly LessonStep[], current: number): number {
  for (let i = current - 1; i >= 0; i--) if (steps[i].type === 'explain') return i;
  return 0;
}

/**
 * The octave fold (story 12 decision, revised after review pass 1): every
 * note of a step moves by the same number of octaves — the smallest shift
 * (0, +12, +24 …) that puts all of them on the active flute's chart, each with
 * a fingering. One shift per step keeps the melodic order and intervals.
 * Null when no single shift fits or there is no chart (a play step then
 * falls back to choose).
 */
export function octaveShift(notes: readonly number[], chart: FingeringChart | null): number | null {
  if (!chart || chart.entries.length === 0) return null;
  if (notes.length === 0) return 0;
  const top = Math.max(...chart.entries.map((e) => e.midi));
  const low = Math.min(...notes);
  for (let shift = 0; low + shift <= top; shift += 12) {
    if (notes.every((n) => fingeringFor(n + shift, chart) !== null)) return shift;
  }
  return null;
}

/** The notes of a step that sound, and so share one octave shift (listen rests are skipped). */
export function stepSoundingNotes(step: LessonStep): readonly number[] {
  switch (step.type) {
    case 'play':
      return step.targets;
    case 'listen':
      return step.sound.filter((m): m is number => m !== null);
    case 'explain':
    case 'choose':
      return step.notes ?? [];
    case 'tap':
      return [];
  }
}

/** A step's octave shift on the active flute (null: no single shift fits). */
export const stepShift = (step: LessonStep, chart: FingeringChart | null): number | null => octaveShift(stepSoundingNotes(step), chart);

/**
 * What a written note sounds like for playback, given its step's shift: the
 * shifted pitch on the active flute, else the written pitch an octave up (a
 * sáo sounds an octave above the staff).
 */
export const playbackMidi = (written: number, shift: number | null): number => written + (shift ?? 12);

/** True when every target of a play step fits the flute under one shift. */
export const playable = (targets: readonly number[], chart: FingeringChart | null): boolean => octaveShift(targets, chart) !== null;
