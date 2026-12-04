import type { TFunction } from '../../app/i18n';
import type { LessonOption } from '../../core/schemas';

/** A choice's label: a note name under the learner's naming settings, or an i18n label. */
export const optionLabel = (t: TFunction, name: (midi: number) => string, o: LessonOption): string =>
  'note' in o ? name(o.note) : t(o.labelKey);
