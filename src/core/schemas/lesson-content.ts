import { CHAPTERS, TOPICS, type ChapterId, type Topic } from '../lessons/topics';
import { appError, type AppError } from '../errors';
import { err, ok, type Result } from '../result';
import { arrayOf, bool, int, isRecord, nonEmptyStr, nonNegInt, nullable, oneOf, optional, positive, shape, type Check } from './validate';

/** The only lesson schema version this build can read (AD-9, AD-15). */
export const LESSON_SCHEMA_VERSION = 1;

/** Written MIDI the lesson staff can draw (A3 … C6). */
export const STAFF_LOW_MIDI = 57;
export const STAFF_HIGH_MIDI = 84;

/** How a step spells black-key notes on the staff and in names (F♯ or G♭); defaults to the learner's setting. */
export type Spelling = 'sharp' | 'flat';

/** Tempo bounds and default for timed listen steps (beats per minute). */
export const LISTEN_MIN_BPM = 40;
export const LISTEN_MAX_BPM = 200;
export const LISTEN_DEFAULT_BPM = 80;

/** A choice: a note name (rendered with the learner's naming settings) or an i18n label. */
export type LessonOption = { note: number } | { labelKey: string };

export type ExplainStep = {
  type: 'explain';
  textKey: string;
  /** Written notes drawn on the staff; each can be tapped to hear it. */
  notes?: number[];
  showNames?: boolean;
  spelling?: Spelling;
};

export type ChooseStep = {
  type: 'choose';
  promptKey: string;
  notes?: number[];
  showNames?: boolean;
  options: LessonOption[];
  /** Index into `options`. */
  answer: number;
  /** One line shown after a wrong pick. */
  whyKey: string;
  spelling?: Spelling;
};

export type PlayStep = {
  type: 'play';
  promptKey: string;
  /** Written MIDI, played in order; folded into the active flute's range at run time (AD-9). */
  targets: number[];
  showNames?: boolean;
  /** Defaults to true; the final step can hide the fingering. */
  showFingering?: boolean;
  /** Written MIDI options used when the step degrades to choose; includes every target. */
  fallbackChoices: number[];
  spelling?: Spelling;
};

export type TapStep = {
  type: 'tap';
  promptKey: string;
  bpm: number;
  beatsPerBar: number;
  /** Bars the learner taps after the one-bar count-in (2–4). */
  bars: number;
  /** Onset beats from the first tapped bar's downbeat, strictly ascending. */
  onsets: number[];
};

export type ListenStep = {
  type: 'listen';
  promptKey: string;
  /**
   * Written MIDI played in sequence; replayable any number of times. `null` is
   * a rest (silence for its slot), allowed only with `beats`.
   */
  sound: (number | null)[];
  /** Length of each `sound` slot in beats, one per slot. Without it every note gets the same short slot. */
  beats?: number[];
  /** Tempo of `beats` (40–200, default 80); only with `beats`. */
  bpm?: number;
  /** Luyến: each note runs into the next with no gap (otherwise notes are detached). */
  legato?: boolean;
  /** Shown on the staff once answered (never hearing alone); required. */
  notes: number[];
  options: LessonOption[];
  answer: number;
  whyKey: string;
  spelling?: Spelling;
};

export type LessonStep = ExplainStep | ChooseStep | PlayStep | TapStep | ListenStep;
export type LessonStepType = LessonStep['type'];

/** A lesson content file (AD-9). Prose lives in the i18n catalogs. */
export type Lesson = {
  schemaVersion: number;
  /** Stable, never renamed: progress and "Học thêm" links use it. */
  slug: string;
  chapter: ChapterId;
  /** Suggested order inside the chapter (1-based). */
  order: number;
  minutes: number;
  titleKey: string;
  summaryKey: string;
  topics: Topic[];
  /** Starter-song slug for "Luyện bài có nốt này". */
  practiceSong?: string;
  steps: LessonStep[];
};

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KEY_RE = /^lesson\.[a-zA-Z]+(\.[a-zA-Z]+)+$/;
const MAX_OPTIONS = 4;
/** Tap tempo bounds (beats per minute). */
export const TAP_MIN_BPM = 40;
export const TAP_MAX_BPM = 200;

/** A stable identity for an option, so duplicates can be spotted. */
const optionId = (o: LessonOption): string => ('note' in o ? `note:${o.note}` : `label:${o.labelKey}`);

const slug: Check = (v, p) => nonEmptyStr(v, p) ?? (SLUG_RE.test(v as string) ? null : `${p}: expected a kebab-case slug`);
const lessonKey: Check = (v, p) => nonEmptyStr(v, p) ?? (KEY_RE.test(v as string) ? null : `${p}: expected a lesson.* i18n key`);
const staffMidi: Check = (v, p) =>
  int(v, p) ??
  ((v as number) >= STAFF_LOW_MIDI && (v as number) <= STAFF_HIGH_MIDI ? null : `${p}: expected a staff note ${STAFF_LOW_MIDI}–${STAFF_HIGH_MIDI}`);
const beat: Check = (v, p) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? null : `${p}: expected a beat >= 0`);

const option: Check = (v, p) => {
  if (!isRecord(v)) return `${p}: expected object`;
  return 'note' in v ? shape({ note: staffMidi })(v, p) : shape({ labelKey: lessonKey })(v, p);
};
const options = arrayOf(option, { minLength: 2 });
const notes = optional(arrayOf(staffMidi, { minLength: 1 }));
const spelling = optional(oneOf('sharp', 'flat'));

const STEP_SHAPES: Record<LessonStepType, Check> = {
  explain: shape({ type: oneOf('explain'), textKey: lessonKey, notes, showNames: optional(bool), spelling }),
  choose: shape({
    type: oneOf('choose'),
    promptKey: lessonKey,
    notes,
    showNames: optional(bool),
    options,
    answer: nonNegInt,
    whyKey: lessonKey,
    spelling,
  }),
  play: shape({
    type: oneOf('play'),
    promptKey: lessonKey,
    targets: arrayOf(staffMidi, { minLength: 1 }),
    showNames: optional(bool),
    showFingering: optional(bool),
    fallbackChoices: arrayOf(staffMidi, { minLength: 2 }),
    spelling,
  }),
  tap: shape({
    type: oneOf('tap'),
    promptKey: lessonKey,
    bpm: positive,
    beatsPerBar: int,
    bars: int,
    onsets: arrayOf(beat, { minLength: 1 }),
  }),
  listen: shape({
    type: oneOf('listen'),
    promptKey: lessonKey,
    sound: arrayOf(nullable(staffMidi), { minLength: 1 }),
    beats: optional(arrayOf(positive, { minLength: 1 })),
    bpm: optional(positive),
    legato: optional(bool),
    notes: arrayOf(staffMidi, { minLength: 1 }),
    options,
    answer: nonNegInt,
    whyKey: lessonKey,
    spelling,
  }),
};

const step: Check = (v, p) => {
  if (!isRecord(v)) return `${p}: expected object`;
  const type = v.type;
  if (typeof type !== 'string' || !Object.hasOwn(STEP_SHAPES, type)) {
    return `${p}.type: expected one of ${Object.keys(STEP_SHAPES).join(', ')}`;
  }
  return STEP_SHAPES[type as LessonStepType](v, p);
};

const baseCheck: Check = shape({
  schemaVersion: oneOf(LESSON_SCHEMA_VERSION),
  slug,
  chapter: oneOf(...CHAPTERS),
  order: (v, p) => int(v, p) ?? ((v as number) >= 1 ? null : `${p}: expected order >= 1`),
  minutes: (v, p) => int(v, p) ?? ((v as number) >= 1 && (v as number) <= 10 ? null : `${p}: expected 1–10 minutes`),
  titleKey: lessonKey,
  summaryKey: lessonKey,
  topics: arrayOf(oneOf(...TOPICS), { minLength: 1 }),
  practiceSong: optional(slug),
  steps: arrayOf(step, { minLength: 1 }),
});

/** Cross-field rules the shape check can't express. */
function stepRules(s: LessonStep, p: string): string | null {
  if (s.type === 'choose' || s.type === 'listen') {
    if (s.options.length > MAX_OPTIONS) return `${p}.options: expected at most ${MAX_OPTIONS} items`;
    if (s.answer >= s.options.length) return `${p}.answer: expected an index into options`;
    if (new Set(s.options.map(optionId)).size !== s.options.length) return `${p}.options: expected distinct options`;
  }
  if (s.type === 'listen') {
    if (s.sound.every((m) => m === null)) return `${p}.sound: expected at least one note`;
    if (s.beats === undefined) {
      if (s.sound.includes(null)) return `${p}.sound: a rest (null) needs beats`;
      if (s.bpm !== undefined) return `${p}.bpm: expected beats with bpm`;
    } else if (s.beats.length !== s.sound.length) {
      return `${p}.beats: expected ${s.sound.length} items, one per sound`;
    }
    if (s.bpm !== undefined && (s.bpm < LISTEN_MIN_BPM || s.bpm > LISTEN_MAX_BPM)) return `${p}.bpm: expected ${LISTEN_MIN_BPM}–${LISTEN_MAX_BPM}`;
  }
  if (s.type === 'play') {
    if (s.fallbackChoices.length > MAX_OPTIONS) return `${p}.fallbackChoices: expected at most ${MAX_OPTIONS} items`;
    if (new Set(s.fallbackChoices).size !== s.fallbackChoices.length) return `${p}.fallbackChoices: expected distinct notes`;
    const missing = s.targets.find((t) => !s.fallbackChoices.includes(t));
    if (missing !== undefined) return `${p}.fallbackChoices: expected to include target ${missing}`;
  }
  if (s.type === 'tap') {
    if (s.bpm < TAP_MIN_BPM || s.bpm > TAP_MAX_BPM) return `${p}.bpm: expected ${TAP_MIN_BPM}–${TAP_MAX_BPM}`;
    if (s.bars < 2 || s.bars > 4) return `${p}.bars: expected 2–4`;
    if (s.beatsPerBar < 2 || s.beatsPerBar > 6) return `${p}.beatsPerBar: expected 2–6`;
    const end = s.bars * s.beatsPerBar;
    for (let i = 0; i < s.onsets.length; i++) {
      if (s.onsets[i] >= end) return `${p}.onsets[${i}]: expected a beat before ${end}`;
      if (i > 0 && s.onsets[i] <= s.onsets[i - 1]) return `${p}.onsets: expected strictly ascending beats`;
    }
  }
  return null;
}

/** Validates a lesson file (AD-9). An unreadable schemaVersion, an unknown topic or a bad step is `content.schema`. */
export function validateLesson(value: unknown): Result<Lesson, AppError> {
  const problem = baseCheck(value, 'Lesson');
  if (problem) return err(appError('content.schema', problem));
  const lesson = value as Lesson;
  for (const [i, s] of lesson.steps.entries()) {
    const rule = stepRules(s, `Lesson.steps[${i}]`);
    if (rule) return err(appError('content.schema', rule));
  }
  return ok(lesson);
}

/** Every i18n key a lesson references (for the catalog coverage test). */
export function lessonKeys(lesson: Lesson): string[] {
  const keys = [lesson.titleKey, lesson.summaryKey];
  const optionKeys = (opts: LessonOption[]) => opts.flatMap((o) => ('labelKey' in o ? [o.labelKey] : []));
  for (const s of lesson.steps) {
    if (s.type === 'explain') keys.push(s.textKey);
    else if (s.type === 'choose' || s.type === 'listen') keys.push(s.promptKey, s.whyKey, ...optionKeys(s.options));
    else keys.push(s.promptKey);
  }
  return keys;
}
