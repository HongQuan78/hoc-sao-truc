import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DEVICE_SETTINGS,
  DEFAULT_SETTINGS,
  validateDeviceSettings,
  validateExpectedNote,
  validateInstrumentProfile,
  validateLessonProgress,
  validateNoteResult,
  validatePracticeSession,
  validateScore,
  validateSettings,
  type ExpectedNote,
  type InstrumentProfile,
  type LessonProgress,
  type NoteResult,
  type PracticeSession,
  type Score,
} from './index';

const profile: InstrumentProfile = {
  id: 'p1',
  name: 'Sáo Đô',
  fluteType: 'sao-truc',
  tong: 'C',
  holes: 6,
  a4Hz: 440,
};

const score: Score = {
  id: 'starter:inh-la-oi',
  title: 'Inh lả ơi',
  source: 'starter',
  musicXml: '<score-partwise/>',
  transpose: 0,
  originalTempoBpm: 80,
  timeSignature: { beats: 2, beatType: 4 },
  keyFifths: 0,
  importedAt: 1,
  contentVersion: 1,
};

const expectedNote: ExpectedNote = {
  scoreId: 's1',
  transpose: 0,
  revision: 1,
  parserVersion: 1,
  noteKey: '0:0:0',
  measureIndex: 0,
  measureLabel: '1',
  beatInMeasure: 0,
  startBeat: 0,
  durationBeat: 1,
  passIndex: 0,
  midi: 72,
};

const session: PracticeSession = {
  id: 'ps1',
  scoreId: 's1',
  profileId: 'p1',
  at: 1,
  mode: 'tempo',
  tempoPct: 80,
  abSection: { fromMeasure: 2, toMeasure: 4 },
  snapshot: {
    profile,
    scoringConfig: { rightNoteCents: 50, zones: { in: 10, near: 25 }, heldMinMs: 300, durationRatio: 0.7 },
    offsets: { micOffsetMs: 40, tapOffsetMs: 0 },
    transpose: 0,
    tempoPct: 80,
  },
  pctCorrect: 75,
  meanCents: 8.5,
  pctOnTime: 60,
};

const noteResult: NoteResult = {
  sessionId: 'ps1',
  noteKey: '0:0:0',
  measureIndex: 0,
  expectedMidi: 72,
  measuredMidi: 84.1,
  centsFromTarget: 10,
  state: 'octave',
  onsetMs: 12,
};

const lesson: LessonProgress = { lessonId: 'doc-khuong-1', currentStep: 2, done: false, updatedAt: 1 };

const cases = [
  ['InstrumentProfile', validateInstrumentProfile, profile, { holes: 8 }],
  ['Score', validateScore, score, { source: 'mp3' }],
  ['ExpectedNote', validateExpectedNote, expectedNote, { measureIndex: -1 }],
  ['PracticeSession', validatePracticeSession, session, { pctCorrect: 120 }],
  ['NoteResult', validateNoteResult, noteResult, { state: 'great' }],
  ['LessonProgress', validateLessonProgress, lesson, { done: 'yes' }],
  ['Settings', validateSettings, DEFAULT_SETTINGS, { language: 'fr' }],
  ['DeviceSettings', validateDeviceSettings, DEFAULT_DEVICE_SETTINGS, { lastSignedIn: 'yes' }],
] as const;

describe('core/schemas', () => {
  it.each(cases)('%s accepts a valid record', (_name, validate, valid) => {
    const r = validate(valid);
    expect(r.ok).toBe(true);
  });

  it.each(cases)('%s rejects an invalid field with content.schema', (_name, validate, valid, patch) => {
    const r = validate({ ...valid, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('content.schema');
  });

  it.each(cases)('%s rejects undeclared fields', (_name, validate, valid) => {
    const r = validate({ ...valid, extra: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.detail).toContain('undeclared');
  });

  it.each(cases)('%s rejects inherited names such as constructor', (_name, validate, valid) => {
    expect(validate({ ...valid, constructor: 1 }).ok).toBe(false);
    expect(validate({ ...valid, toString: 1 }).ok).toBe(false);
  });

  it('Settings no longer carries the per-device fields (IndexedDB v3)', () => {
    expect(validateSettings({ ...DEFAULT_SETTINGS, device: DEFAULT_DEVICE_SETTINGS }).ok).toBe(false);
  });

  it('rejects non-objects', () => {
    expect(validateSettings(null).ok).toBe(false);
    expect(validateScore([]).ok).toBe(false);
  });

  it('accepts a session without A–B section and on-time %', () => {
    expect(validatePracticeSession({ ...session, abSection: null, pctOnTime: null, mode: 'wait' }).ok).toBe(true);
  });
});
