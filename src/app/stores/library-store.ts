/**
 * Library state (CAP-3): the stored scores, starter-song metadata and the
 * Import dialog request. Persistence only through repositories (AD-8).
 */
import { create } from 'zustand';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { createExpectedNoteRepo } from '../../adapters/storage/expected-note-repo';
import { createScoreRepo, type ScoreRepo } from '../../adapters/storage/score-repo';
import { createSongPrefRepo, type SongPrefPatch } from '../../adapters/storage/song-pref-repo';
import { appError, type AppError } from '../../core/errors';
import { parseScore, PARSER_VERSION, toExpectedNotes, type ParsedNote, type ScoreMeta } from '../../core/musicxml';
import { err, ok, type Err, type Result } from '../../core/result';
import type { ExpectedNote, Score, SongContent, SongPref } from '../../core/schemas';
import { clampTempo } from '../../core/timing';
import { shippedStarterSlugs } from '../content/songs';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { requestPersistentStorage } from '../storage/persist';
import { useStorageStore } from './storage-store';

/** What a starter card shows beyond the Score itself. */
export type StarterInfo = Pick<SongContent, 'slug' | 'difficulty' | 'originKey' | 'provisional'>;

/** What saving an import needs (an `ImportDraft` from app/library/import fits). */
export type ImportInput = {
  musicXml: string;
  meta: ScoreMeta;
  notes: readonly ParsedNote[];
  /** Where the MusicXML came from; MIDI conversions carry the "Thử nghiệm" marker. Default 'musicxml'. */
  source?: 'musicxml' | 'midi';
};

export type ImportRequest = {
  open: boolean;
  /** A dropped file to read right away, or null to let the learner choose one. */
  file: File | null;
  /** Bumped on every request so a second drop re-reads even while open. */
  nonce: number;
};

export type LibraryState = {
  scores: Score[];
  /** Keyed by Score id (`starter:<slug>`), in display order. */
  starters: Record<string, StarterInfo>;
  /** Per-song preferences (tempo, hidden), keyed by Score id. */
  prefs: Record<string, SongPref>;
  loaded: boolean;
  importRequest: ImportRequest;
  /** The score `saveImport` stored last, until Library has highlighted its card (`clearLastImported`). */
  lastImportedId: string | null;
  hydrate: (scores: Score[], starters: Record<string, StarterInfo>, prefs?: Record<string, SongPref>) => void;
  /** Saves an import with the chosen transpose and caches its ExpectedNotes (AD-5). */
  saveImport: (input: ImportInput, transpose: number) => Promise<Result<Score, AppError>>;
  /** Deletes an imported (or retired starter) score with its cache, history and prefs. Current starter songs can't be deleted. */
  remove: (id: string) => Promise<Result<void, AppError>>;
  /** Hides a starter song from the starters list, or shows it again. History is kept. */
  setHidden: (id: string, hidden: boolean) => Promise<Result<void, AppError>>;
  /** Remembers the song's tempo ratio (clamped to 25–150% by `clampTempo`; the transport has already snapped it to the BPM grid). */
  saveTempo: (id: string, pct: number) => Promise<Result<void, AppError>>;
  /** The ExpectedNotes for the score's current transpose: cached, or rebuilt on a key mismatch. */
  expectedNotes: (scoreId: string) => Promise<Result<ExpectedNote[], AppError>>;
  openImport: (file?: File | null) => void;
  closeImport: () => void;
  clearLastImported: () => void;
};

export const isStarterId = (id: string): boolean => id.startsWith('starter:');

function repo(): Result<ScoreRepo, AppError> {
  const db = useStorageStore.getState().db;
  return db ? ok(createScoreRepo(db)) : err(appError('storage.write', 'no database'));
}

/** A starter whose slug is in the loaded content (shown in the starters list). */
const isLoadedStarter = (id: string, starters: Record<string, StarterInfo>): boolean => Object.hasOwn(starters, id);

const SHIPPED_STARTER_IDS = new Set(shippedStarterSlugs().map((slug) => `starter:${slug}`));

/**
 * A starter this build ships (its song file is bundled), whether or not the file
 * loaded. Never deletable and never retired; one that failed to load is listed nowhere.
 */
const isCurrentStarter = (id: string, starters: Record<string, StarterInfo>): boolean =>
  SHIPPED_STARTER_IDS.has(id) || isLoadedStarter(id, starters);

function failed<T>(r: Result<T, AppError>): r is Err<AppError> {
  if (!r.ok) recordErrorCode(r.error.code);
  return !r.ok;
}

export const useLibraryStore = create<LibraryState>()((set, get) => ({
  scores: [],
  starters: {},
  prefs: {},
  loaded: false,
  importRequest: { open: false, file: null, nonce: 0 },
  lastImportedId: null,
  hydrate: (scores, starters, prefs = {}) => set({ scores, starters, prefs, loaded: true }),

  saveImport: async ({ musicXml, meta, notes, source = 'musicxml' }, transpose) => {
    const db = useStorageStore.getState().db;
    if (!db) return err(appError('storage.write', 'no database'));
    const score: Score = {
      id: crypto.randomUUID(),
      title: meta.title,
      source,
      musicXml,
      transpose,
      originalTempoBpm: meta.tempoBpm,
      timeSignature: meta.timeSignature,
      keyFifths: meta.keyFifths,
      importedAt: Date.now(),
    };
    const stored = await createScoreRepo(db).put(score);
    if (failed(stored)) return stored;
    const cached = await createExpectedNoteRepo(db).replace(
      { scoreId: score.id, transpose, parserVersion: PARSER_VERSION },
      toExpectedNotes(score.id, transpose, notes),
    );
    // The score is saved either way; a missing cache is rebuilt on first use.
    if (!cached.ok) recordErrorCode(cached.error.code);
    set({ scores: [...get().scores, stored.value], lastImportedId: stored.value.id });
    void requestPersistentStorage();
    return stored;
  },

  remove: async (id) => {
    if (isCurrentStarter(id, get().starters)) {
      return err(appError('storage.write', 'starter songs cannot be deleted'));
    }
    const rp = repo();
    if (failed(rp)) return rp;
    const r = await rp.value.remove(id);
    if (failed(r)) return r;
    const { [id]: _gone, ...prefs } = get().prefs;
    set({ scores: get().scores.filter((s) => s.id !== id), prefs });
    return ok(undefined);
  },

  setHidden: (id, hidden) => patchPref(id, { hidden: hidden ? true : undefined }),

  saveTempo: (id, pct) => patchPref(id, { tempoPct: clampTempo(pct) }),

  expectedNotes: async (scoreId) => {
    const db = useStorageStore.getState().db;
    if (!db) return err(appError('storage.write', 'no database'));
    const score = await createScoreRepo(db).get(scoreId);
    if (failed(score)) return score;
    if (!score.value) return err(appError('content.schema', `no score ${scoreId}`));
    const key = { scoreId, transpose: score.value.transpose, parserVersion: PARSER_VERSION };
    const notes = createExpectedNoteRepo(db);
    const hit = await notes.get(key);
    if (failed(hit)) return hit;
    if (hit.value) return ok(hit.value);
    const tree = parseXmlTree(score.value.musicXml);
    if (failed(tree)) return tree;
    const parsed = parseScore(tree.value, score.value.title);
    if (failed(parsed)) return parsed;
    const rows = toExpectedNotes(scoreId, key.transpose, parsed.value.notes);
    const cached = await notes.replace(key, rows);
    if (failed(cached)) return ok(rows);
    return cached;
  },

  openImport: (file = null) =>
    set((s) => ({ importRequest: { open: true, file, nonce: s.importRequest.nonce + 1 } })),
  closeImport: () => set((s) => ({ importRequest: { ...s.importRequest, open: false, file: null } })),
  clearLastImported: () => set({ lastImportedId: null }),
}));

/** Writes one SongPref change through the repository, then mirrors the stored row in `prefs`. */
async function patchPref(id: string, patch: SongPrefPatch): Promise<Result<void, AppError>> {
  const db = useStorageStore.getState().db;
  if (!db) {
    const e = err(appError('storage.write', 'no database'));
    recordErrorCode(e.error.code);
    return e;
  }
  const r = await createSongPrefRepo(db).patch(id, patch);
  if (failed(r)) return r;
  const { [id]: _old, ...rest } = useLibraryStore.getState().prefs;
  useLibraryStore.setState({ prefs: r.value ? { ...rest, [id]: r.value } : rest });
  return ok(undefined);
}

/** True when a starter is a retired one: stored as `starter:<slug>` but its slug no longer ships. */
export const isRetiredStarter = (score: Score, starters: Record<string, StarterInfo>): boolean =>
  (score.source === 'starter' || isStarterId(score.id)) && !isCurrentStarter(score.id, starters);

/**
 * Visible starter songs and hidden ones, both in content order, then the learner's
 * songs newest first. Retired starters count as the learner's songs (their hidden flag is ignored).
 */
export function splitLibrary(
  scores: readonly Score[],
  starters: Record<string, StarterInfo>,
  prefs: Record<string, SongPref> = {},
): { starters: Score[]; hidden: Score[]; imports: Score[] } {
  const order = Object.keys(starters);
  const current = scores
    .filter((s) => isLoadedStarter(s.id, starters))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const imports = scores.filter((s) => !isCurrentStarter(s.id, starters)).sort((a, b) => b.importedAt - a.importedAt);
  return {
    starters: current.filter((s) => prefs[s.id]?.hidden !== true),
    hidden: current.filter((s) => prefs[s.id]?.hidden === true),
    imports,
  };
}
