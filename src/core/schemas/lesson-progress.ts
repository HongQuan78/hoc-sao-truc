import { bool, nonEmptyStr, nonNegInt, num, shape, validator } from './validate';

export type LessonProgress = {
  /** Stable slug, never renamed (AD-9). */
  lessonId: string;
  currentStep: number;
  done: boolean;
  updatedAt: number;
};

export const validateLessonProgress = validator<LessonProgress>(
  'LessonProgress',
  shape({
    lessonId: nonEmptyStr,
    currentStep: nonNegInt,
    done: bool,
    updatedAt: num,
  }),
);
