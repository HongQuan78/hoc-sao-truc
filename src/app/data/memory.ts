/**
 * The in-memory adapter set (AD-8) for the `unknown` data mode: a signed-in
 * device that started offline. Plain Maps behind the same ports as IndexedDB,
 * so every store works unchanged; nothing outlives the page and nothing
 * user-owned is written anywhere. Rows are validated like the Dexie adapters.
 */
import { appError } from '../../core/errors';
import type {
  AdapterSet,
  DeviceSettingsRepo,
  ExpectedNoteKey,
  ExpectedNoteRepo,
  LessonRepo,
  PracticeRepo,
  PracticeSummary,
  ProfileRepo,
  ScoreRepo,
  SongPrefRepo,
  SyncedSettingsRepo,
} from '../../core/ports';
import { err, ok } from '../../core/result';
import {
  DEFAULT_SETTINGS,
  validateExpectedNote,
  validateInstrumentProfile,
  validateLessonProgress,
  validateNoteResult,
  validatePracticeSession,
  validateScore,
  validateSettings,
  validateSongPref,
  type ExpectedNote,
  type InstrumentProfile,
  type LessonProgress,
  type NoteResult,
  type PracticeSession,
  type Score,
  type Settings,
  type SongPref,
} from '../../core/schemas';

export type MemorySeed = { settings: Settings; profiles: readonly InstrumentProfile[] };

/** structuredClone keeps callers from mutating stored rows, as IndexedDB would. */
const copy = <T>(v: T): T => structuredClone(v);

const sameKey = (row: ExpectedNote, key: ExpectedNoteKey) =>
  row.scoreId === key.scoreId &&
  row.revision === key.revision &&
  row.transpose === key.transpose &&
  row.parserVersion === key.parserVersion;

const byTime = (a: ExpectedNote, b: ExpectedNote) => a.startBeat - b.startBeat;

/**
 * A fresh set of Map-backed repositories seeded with `seed`. `device` is passed
 * in: per-device settings stay in IndexedDB in every mode.
 */
export function createMemoryAdapterSet(device: DeviceSettingsRepo, seed: MemorySeed = { settings: DEFAULT_SETTINGS, profiles: [] }): AdapterSet {
  let settingsRow: Settings = copy(seed.settings);
  const profileRows = new Map<string, InstrumentProfile>(seed.profiles.map((p) => [p.id, copy(p)]));
  const scoreRows = new Map<string, Score>();
  const prefRows = new Map<string, SongPref>();
  const lessonRows = new Map<string, LessonProgress>();
  const sessionRows = new Map<string, PracticeSession>();
  const resultRows = new Map<string, NoteResult[]>();
  const noteRows = new Map<string, ExpectedNote[]>();

  const dropSessionsOf = (scoreId: string) => {
    for (const [id, s] of sessionRows) {
      if (s.scoreId !== scoreId) continue;
      sessionRows.delete(id);
      resultRows.delete(id);
    }
  };

  const settings: SyncedSettingsRepo = {
    async get() {
      return ok(copy(settingsRow));
    },
    async put(next) {
      const valid = validateSettings(next);
      if (!valid.ok) return valid;
      settingsRow = copy(valid.value);
      return valid;
    },
  };

  const profiles: ProfileRepo = {
    async list() {
      return ok([...profileRows.values()].map(copy));
    },
    async put(profile) {
      const valid = validateInstrumentProfile(profile);
      if (!valid.ok) return valid;
      profileRows.set(valid.value.id, copy(valid.value));
      return valid;
    },
    async remove(id) {
      profileRows.delete(id);
      return ok(undefined);
    },
  };

  const scores: ScoreRepo = {
    async list() {
      return ok([...scoreRows.values()].map(copy));
    },
    async get(id) {
      const row = scoreRows.get(id);
      return ok(row ? copy(row) : null);
    },
    async put(score) {
      const valid = validateScore(score);
      if (!valid.ok) return valid;
      scoreRows.set(valid.value.id, copy(valid.value));
      return valid;
    },
    async remove(id) {
      noteRows.delete(id);
      dropSessionsOf(id);
      prefRows.delete(id);
      scoreRows.delete(id);
      return ok(undefined);
    },
  };

  const songPrefs: SongPrefRepo = {
    async list() {
      return ok([...prefRows.values()].map(copy));
    },
    async patch(scoreId, patch) {
      const base = prefRows.get(scoreId) ?? { scoreId };
      const merged: SongPref = { ...base, ...patch, scoreId };
      const next: SongPref = { scoreId };
      if (merged.tempoPct !== undefined) next.tempoPct = merged.tempoPct;
      if (merged.hidden !== undefined) next.hidden = merged.hidden;
      const valid = validateSongPref(next);
      if (!valid.ok) return valid;
      if (next.tempoPct === undefined && next.hidden === undefined) {
        prefRows.delete(scoreId);
        return ok(null);
      }
      prefRows.set(scoreId, copy(valid.value));
      return ok(valid.value);
    },
  };

  const lessons: LessonRepo = {
    async get(lessonId) {
      const row = lessonRows.get(lessonId);
      return ok(row ? copy(row) : null);
    },
    async all() {
      return ok(Object.fromEntries([...lessonRows].map(([k, v]) => [k, copy(v)])));
    },
    async put(progress) {
      const valid = validateLessonProgress(progress);
      if (!valid.ok) return valid;
      lessonRows.set(valid.value.lessonId, copy(valid.value));
      return valid;
    },
  };

  const practice: PracticeRepo = {
    async saveRun(session, rows) {
      const valid = validatePracticeSession(session);
      if (!valid.ok) return valid;
      const checked: NoteResult[] = [];
      for (const row of rows) {
        const r = validateNoteResult(row);
        if (!r.ok) return r;
        if (r.value.sessionId !== session.id) return err(appError('content.schema', `NoteResult.sessionId: expected ${session.id}`));
        checked.push(copy(r.value));
      }
      if (sessionRows.has(session.id)) return err(appError('storage.write', `session ${session.id} exists`));
      sessionRows.set(session.id, copy(valid.value));
      resultRows.set(session.id, checked);
      return valid;
    },
    async listForScore(scoreId) {
      return ok([...sessionRows.values()].filter((s) => s.scoreId === scoreId).sort((a, b) => b.at - a.at).map(copy));
    },
    async rowsFor(sessionId) {
      return ok((resultRows.get(sessionId) ?? []).map(copy));
    },
    async summaries() {
      const out: Record<string, PracticeSummary> = {};
      for (const s of sessionRows.values()) {
        const prev = out[s.scoreId];
        out[s.scoreId] = prev
          ? { scoreId: s.scoreId, bestPct: Math.max(prev.bestPct, s.pctCorrect), lastAt: Math.max(prev.lastAt, s.at) }
          : { scoreId: s.scoreId, bestPct: s.pctCorrect, lastAt: s.at };
      }
      return ok(out);
    },
    async removeForScore(scoreId) {
      dropSessionsOf(scoreId);
      return ok(undefined);
    },
  };

  const expectedNotes: ExpectedNoteRepo = {
    async get(key) {
      const rows = noteRows.get(key.scoreId);
      if (!rows || rows.length === 0 || !rows.every((r) => sameKey(r, key))) return ok(null);
      return ok(rows.map(copy).sort(byTime));
    },
    async replace(key, rows) {
      for (const row of rows) {
        const r = validateExpectedNote(row);
        if (!r.ok) return r;
        if (!sameKey(row, key)) return err(appError('content.schema', `row ${row.noteKey} does not carry the cache key`));
      }
      noteRows.set(key.scoreId, rows.map(copy));
      return ok([...rows].sort(byTime));
    },
    async removeForScore(scoreId) {
      noteRows.delete(scoreId);
      return ok(undefined);
    },
  };

  return { profiles, scores, songPrefs, lessons, practice, expectedNotes, settings, device };
}
