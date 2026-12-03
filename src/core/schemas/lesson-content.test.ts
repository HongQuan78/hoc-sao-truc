import { describe, expect, it } from 'vitest';
import { lessonKeys, validateLesson, type Lesson } from './index';

const lesson = (): Lesson => ({
  schemaVersion: 1,
  slug: 'mi-fa-sol',
  chapter: 'staff',
  order: 2,
  minutes: 3,
  titleKey: 'lesson.x.title',
  summaryKey: 'lesson.x.summary',
  topics: ['staff.notes'],
  practiceSong: 'trong-com',
  steps: [
    { type: 'explain', textKey: 'lesson.x.intro', notes: [64, 65, 67], showNames: true },
    { type: 'choose', promptKey: 'lesson.x.q', notes: [65], options: [{ note: 64 }, { note: 65 }], answer: 1, whyKey: 'lesson.x.why' },
    { type: 'play', promptKey: 'lesson.x.play', targets: [64], fallbackChoices: [64, 65, 67] },
    { type: 'listen', promptKey: 'lesson.x.listen', sound: [64, 67], notes: [64, 67], options: [{ labelKey: 'lesson.x.up' }, { labelKey: 'lesson.x.down' }], answer: 0, whyKey: 'lesson.x.lwhy' },
    { type: 'tap', promptKey: 'lesson.x.tap', bpm: 80, beatsPerBar: 4, bars: 2, onsets: [0, 1, 2, 3, 4, 6] },
  ],
});

const withStep = (i: number, patch: Record<string, unknown>) => {
  const l = lesson() as unknown as { steps: Record<string, unknown>[] };
  l.steps[i] = { ...l.steps[i], ...patch };
  return l;
};

describe('validateLesson (AD-9)', () => {
  it('accepts every step type', () => {
    expect(validateLesson(lesson()).ok).toBe(true);
  });

  it.each([
    ['an unknown topic', { ...lesson(), topics: ['staff.notes', 'made.up'] }, 'topics[1]'],
    ['no topics', { ...lesson(), topics: [] }, 'topics'],
    ['an unknown chapter', { ...lesson(), chapter: 'history' }, 'chapter'],
    ['a future schemaVersion', { ...lesson(), schemaVersion: 2 }, 'schemaVersion'],
    ['a bad slug', { ...lesson(), slug: 'Mi Fa Sol' }, 'slug'],
    ['an undeclared field', { ...lesson(), points: 50 }, 'points'],
    ['a non-lesson prose key', { ...lesson(), titleKey: 'nav.library' }, 'titleKey'],
    ['an unknown step type', withStep(0, { type: 'drag' }), 'steps[0].type'],
    ['an answer outside the options', withStep(1, { answer: 5 }), 'steps[1].answer'],
    ['a single option', withStep(1, { options: [{ note: 64 }], answer: 0 }), 'steps[1].options'],
    ['five options', withStep(1, { options: [60, 62, 64, 65, 67].map((note) => ({ note })) }), 'steps[1].options'],
    ['a note off the staff', withStep(0, { notes: [40] }), 'steps[0].notes[0]'],
    ['fallback choices without the target', withStep(2, { fallbackChoices: [65, 67] }), 'fallbackChoices'],
    ['one tapped bar', withStep(4, { bars: 1 }), 'bars'],
    ['an onset past the last bar', withStep(4, { onsets: [0, 8] }), 'onsets[1]'],
    ['onsets out of order', withStep(4, { onsets: [1, 0] }), 'onsets'],
    ['duplicate choose options', withStep(1, { options: [{ note: 64 }, { note: 64 }] }), 'steps[1].options'],
    ['duplicate listen options', withStep(3, { options: [{ labelKey: 'lesson.x.up' }, { labelKey: 'lesson.x.up' }] }), 'steps[3].options'],
    ['a listen step without notes', withStep(3, { notes: undefined }), 'steps[3].notes'],
    ['a tap tempo below 40 bpm', withStep(4, { bpm: 30 }), 'steps[4].bpm'],
    ['a tap tempo above 200 bpm', withStep(4, { bpm: 240 }), 'steps[4].bpm'],
    ['an unknown spelling', withStep(0, { spelling: 'double' }), 'steps[0].spelling'],
    ['beats that do not match the sound', withStep(3, { beats: [1] }), 'steps[3].beats'],
    ['a rest without beats', withStep(3, { sound: [64, null, 67] }), 'steps[3].sound'],
    ['only rests', withStep(3, { sound: [null], beats: [1] }), 'steps[3].sound'],
    ['a zero-beat slot', withStep(3, { beats: [1, 0] }), 'steps[3].beats[1]'],
    ['a listen tempo above 200 bpm', withStep(3, { beats: [1, 1], bpm: 240 }), 'steps[3].bpm'],
    ['a listen tempo below 40 bpm', withStep(3, { beats: [1, 1], bpm: 20 }), 'steps[3].bpm'],
    ['a listen tempo without beats', withStep(3, { bpm: 80 }), 'steps[3].bpm'],
    ['a non-boolean legato', withStep(3, { legato: 'yes' }), 'steps[3].legato'],
  ])('rejects %s', (_name, value, path) => {
    const r = validateLesson(value);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.code).toBe('content.schema');
      expect(r.error.detail).toContain(path);
    }
  });

  it('accepts flat spelling, timed listen sounds with rests, and legato', () => {
    expect(validateLesson(withStep(0, { notes: [70], spelling: 'flat' })).ok).toBe(true);
    expect(validateLesson(withStep(2, { targets: [70], fallbackChoices: [69, 70], spelling: 'flat' })).ok).toBe(true);
    expect(validateLesson(withStep(3, { sound: [67, 67, null, 67], beats: [1, 1, 1, 1], bpm: 80, notes: [67, 67, 67] })).ok).toBe(true);
    expect(validateLesson(withStep(3, { sound: [67, 69], beats: [1, 2], legato: true })).ok).toBe(true);
    expect(validateLesson(withStep(3, { sound: [69, 67], beats: [0.25, 2] })).ok).toBe(true);
  });

  it('lists every prose key the lesson uses', () => {
    expect(lessonKeys(lesson())).toEqual([
      'lesson.x.title',
      'lesson.x.summary',
      'lesson.x.intro',
      'lesson.x.q',
      'lesson.x.why',
      'lesson.x.play',
      'lesson.x.listen',
      'lesson.x.lwhy',
      'lesson.x.up',
      'lesson.x.down',
      'lesson.x.tap',
    ]);
  });
});
