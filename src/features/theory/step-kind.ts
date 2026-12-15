import type { ComponentType, SVGProps } from 'react';
import type { LessonStep, LessonStepType } from '../../core/schemas';
import { CheckIcon, InfoIcon, ListenIcon, MicIcon, TapIcon } from '../../ui';

/** The icon of each step type (key-theory legend): ✓ Chọn đáp án, mic Thổi thử, ◎ Gõ nhịp, speaker Nghe & nhận. */
export const STEP_ICON: Record<LessonStepType, ComponentType<SVGProps<SVGSVGElement>>> = {
  explain: InfoIcon,
  choose: CheckIcon,
  play: MicIcon,
  tap: TapIcon,
  listen: ListenIcon,
};

/** The exercise types of a lesson, in order of first appearance (explanations are not exercises). */
export function exerciseTypesOf(steps: readonly LessonStep[]): LessonStepType[] {
  const types: LessonStepType[] = [];
  for (const s of steps) if (s.type !== 'explain' && !types.includes(s.type)) types.push(s.type);
  return types;
}

/** Up to `max` distinct written notes from a lesson's steps, in order (the hero illustration). */
export function lessonNotesOf(steps: readonly LessonStep[], max = 3): number[] {
  const notes: number[] = [];
  const add = (list: readonly (number | null)[] | undefined) => {
    for (const m of list ?? []) if (m !== null && notes.length < max && !notes.includes(m)) notes.push(m);
  };
  for (const s of steps) {
    if (s.type === 'play') add(s.targets);
    else if (s.type === 'explain' || s.type === 'choose' || s.type === 'listen') add(s.notes);
  }
  return notes;
}
