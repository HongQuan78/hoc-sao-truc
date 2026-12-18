import 'fake-indexeddb/auto';
import { strToU8, zipSync } from 'fflate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRange } from '../../core/music';
import { PARSER_VERSION } from '../../core/musicxml';
import { appError, type AppError } from '../../core/errors';
import { DEFAULT_SETTINGS, scoreRevision, starterScoreId, type SongContent } from '../../core/schemas';
import { FIXTURES } from '../../test-fixtures/musicxml/golden';
import { loadStarterSongs } from '../content/songs';
import { clearErrorCodes, recentErrorCodes } from '../error-boundary/diagnostics';
import { bootStorage } from '../storage/boot';
import { resetPersistRequest } from '../storage/persist';
import { useLibraryStore } from '../stores/library-store';
import { useProfileStore } from '../stores/profile-store';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { err, ok, type Result } from '../../core/result';
import type { ScoreFileLike } from '../../adapters/score/read-file';
import { activeRange, preferredPart, prepareImport, rangeReport, type ImportDraft } from './import';
import { upsertStarter } from './starters';
import { closeData, data } from '../data';

let counter = 0;

/** prepareImport for a score file: the draft itself (MIDI files stop for choices instead). */
async function prepareDraft(file: ScoreFileLike) {
  const r = await prepareImport(file);
  if (!r.ok) return r;
  if (r.value.kind !== 'draft') throw new Error('expected a score draft');
  return ok(r.value.draft);
}

let dbName = '';

const repos = () => data.repos()!;

async function value<T>(p: Promise<Result<T, AppError>>): Promise<T> {
  const r = await p;
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const scoreOf = (id: string) => value(repos().scores.get(id));

async function setTranspose(id: string, transpose: number) {
  const score = (await scoreOf(id))!;
  await value(repos().scores.put({ ...score, transpose }));
}

/** The cached ExpectedNote rows of a score under (revision, transpose, PARSER_VERSION), or [] on a miss. */
async function cachedAt(scoreId: string, revision: number, transpose: number) {
  return (await value(repos().expectedNotes.get({ scoreId, revision, transpose, parserVersion: PARSER_VERSION }))) ?? [];
}

/** The cached rows under the score's current key. */
async function cached(scoreId: string) {
  const score = (await scoreOf(scoreId))!;
  return cachedAt(scoreId, scoreRevision(score), score.transpose);
}

const failCacheWriteOnce = () =>
  vi.spyOn(repos().expectedNotes, 'replace').mockResolvedValueOnce(err(appError('storage.write', 'disk full')));

async function boot(name = dbName) {
  closeData();
  useStorageStore.setState({ issue: null });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  await bootStorage(name);
}

const fileOf = (name: string, text: string) => new File([text], name);

/** One-part score with the given notes (quarter notes, 4 per 4/4 bar). */
const melody = (...steps: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0"><work><work-title>Thử</work-title></work><part-list><score-part id="P1"/></part-list><part id="P1">${[0, 1]
  .map(
    (bar) =>
      `<measure number="${bar + 1}">${bar === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : ''}${steps
        .slice(bar * 4, bar * 4 + 4)
        .map((s) => `<note><pitch><step>${s[0]}</step><octave>${s[1]}</octave></pitch><duration>1</duration><voice>1</voice></note>`)
        .join('')}</measure>`,
  )
  .join('')}</part></score-partwise>`;

beforeEach(async () => {
  dbName = `library-test-${++counter}`;
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  resetPersistRequest();
  clearErrorCodes();
  await boot();
});

afterEach(() => {
  closeData();
  useStorageStore.setState({ issue: null });
});

describe('starter songs at boot (AD-8, AD-9)', () => {
  it('a fresh install stores every starter as starter:<slug> with cached notes', async () => {
    const { songs } = await loadStarterSongs();
    const lib = useLibraryStore.getState();
    expect(lib.loaded).toBe(true);
    expect(Object.keys(lib.starters)).toEqual(songs.map((s) => starterScoreId(s.slug)));
    for (const s of songs) {
      const stored = await scoreOf(starterScoreId(s.slug));
      expect(stored).toMatchObject({ source: 'starter', contentVersion: s.contentVersion, transpose: 0, title: s.title });
      // A starter's notes are keyed by its contentVersion (AD-8).
      expect((await cachedAt(stored!.id, s.contentVersion, 0)).length).toBeGreaterThan(0);
    }
  });

  it('upserts only when contentVersion changes, keeping transpose and importedAt', async () => {
    const [song] = (await loadStarterSongs()).songs;
    const id = starterScoreId(song.slug);
    const before = (await scoreOf(id))!;
    await setTranspose(id, 2);

    const same = await upsertStarter(repos(), song, before.importedAt + 1000);
    expect(same.ok && same.value.transpose).toBe(2);

    const changed: SongContent = { ...song, contentVersion: song.contentVersion + 1, musicXml: melody('D5', 'E5', 'F5', 'G5') };
    const r = await upsertStarter(repos(), changed, before.importedAt + 5000);
    expect(r.ok).toBe(true);
    const after = (await scoreOf(id))!;
    expect(after).toMatchObject({ contentVersion: song.contentVersion + 1, transpose: 2, importedAt: before.importedAt });
    expect(after.musicXml).toBe(changed.musicXml);
    const rows = await cached(id);
    expect(rows.map((n) => n.midi)).toEqual([76, 78, 79, 81]);
    expect(rows.every((n) => n.transpose === 2 && n.revision === song.contentVersion + 1)).toBe(true);
    // The old revision's cache is gone.
    expect(await cachedAt(id, song.contentVersion, 2)).toEqual([]);
  });

  it('a starter whose XML cannot be parsed is content.schema and the app keeps running', async () => {
    const [song] = (await loadStarterSongs()).songs;
    const r = await upsertStarter(repos(), { ...song, slug: 'broken', contentVersion: 1, musicXml: '<oops' });
    expect(!r.ok && r.error.code).toBe('content.schema');
  });
});

describe('import pipeline (CAP-3, CAP-5)', () => {
  it('a valid file is previewed, saved, cached under PARSER_VERSION and survives a reload', async () => {
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { ...navigator, storage: { persist, persisted: async () => false } });
    const draft = await prepareDraft(fileOf('ties.musicxml', FIXTURES['ties.musicxml']));
    expect(draft.ok).toBe(true);
    if (!draft.ok) return;
    expect(draft.value.meta).toMatchObject({ title: 'Ties', noteCount: 4, tempoBpm: 90 });

    const saved = await useLibraryStore.getState().saveImport(draft.value, 0);
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(saved.value.musicXml).toBe(FIXTURES['ties.musicxml']);
    expect(persist).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();

    await boot();
    const ids = useLibraryStore.getState().scores.map((s) => s.id);
    expect(ids).toContain(saved.value.id);
    // A guest import is revision 1.
    expect(await cachedAt(saved.value.id, 1, 0)).toHaveLength(4);
  });

  it('an .mxl is saved as uncompressed XML and survives a reload', async () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8(
        '<?xml version="1.0"?><container><rootfiles><rootfile full-path="score.musicxml"/></rootfiles></container>',
      ),
      'score.musicxml': strToU8(FIXTURES['chords.musicxml']),
    });
    const draft = await prepareDraft(new File([zip], 'chords.mxl'));
    if (!draft.ok) throw new Error(`prepare failed: ${draft.error.code}`);
    const saved = await useLibraryStore.getState().saveImport(draft.value, 0);
    if (!saved.ok) throw new Error('save failed');
    await boot();
    const stored = useLibraryStore.getState().scores.find((s) => s.id === saved.value.id);
    expect(stored?.musicXml).toBe(FIXTURES['chords.musicxml']);
  });

  it('wrong type, too large, malformed and melody-less files are typed errors', async () => {
    const pdf = await prepareDraft(fileOf('song.pdf', '%PDF'));
    expect(!pdf.ok && pdf.error.code).toBe('import.unsupported');
    const big = await prepareDraft({ name: 'big.musicxml', size: 6 * 1024 * 1024, arrayBuffer: vi.fn() });
    expect(!big.ok && big.error.code).toBe('import.tooLarge');
    const bad = await prepareDraft(fileOf('bad.xml', '<score-partwise>'));
    expect(!bad.ok && bad.error.code).toBe('import.badFile');
    const rests = await prepareDraft(
      fileOf('rests.xml', '<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1"><note><rest/><duration>4</duration></note></measure></part></score-partwise>'),
    );
    expect(!rests.ok && rests.error.code).toBe('import.noMelody');
    expect(recentErrorCodes()).toEqual(['import.unsupported', 'import.tooLarge', 'import.badFile', 'import.noMelody']);
  });

  it('one note below the flute: suggestion +2; accepted, the cached notes are all in range', async () => {
    const range = activeRange({ tong: 'D', holes: 6 })!;
    expect(range).toEqual({ low: 74, high: 98 });
    const draft = await prepareDraft(fileOf('low.musicxml', melody('C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6')));
    if (!draft.ok) throw new Error('prepare failed');
    const report = rangeReport(draft.value.notes, range);
    expect(report.check.low).toBe(1);
    expect(report.check.outOfRange[0].note.measureLabel).toBe('1');
    expect(report.suggestion).toBe(2);

    const saved = await useLibraryStore.getState().saveImport(draft.value, report.suggestion!);
    if (!saved.ok) throw new Error('save failed');
    expect(saved.value.transpose).toBe(2);
    expect(saved.value.musicXml).toBe(draft.value.musicXml);
    const notes = await useLibraryStore.getState().expectedNotes(saved.value.id);
    if (!notes.ok) throw new Error('notes failed');
    expect(notes.value[0].midi).toBe(74);
    expect(checkRange(notes.value, range).outOfRange).toEqual([]);
  });

  it('expectedNotes rebuilds the cache when the key no longer matches', async () => {
    const draft = await prepareDraft(fileOf('a.musicxml', FIXTURES['pickup.musicxml']));
    if (!draft.ok) throw new Error('prepare failed');
    const saved = await useLibraryStore.getState().saveImport(draft.value, 0);
    if (!saved.ok) throw new Error('save failed');
    await setTranspose(saved.value.id, -1);
    const notes = await useLibraryStore.getState().expectedNotes(saved.value.id);
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual([73, 78, 78, 80, 82]);
    const rows = await cached(saved.value.id);
    expect(rows).toHaveLength(5);
    expect(rows.every((n) => n.transpose === -1 && n.revision === 1 && n.parserVersion === PARSER_VERSION)).toBe(true);
    expect(await cachedAt(saved.value.id, 1, 0)).toEqual([]);
  });

  it('a failed cache write on save still saves the score; expectedNotes rebuilds and caches later', async () => {
    const draft = await prepareDraft(fileOf('a.musicxml', FIXTURES['pickup.musicxml']));
    if (!draft.ok) throw new Error('prepare failed');
    const spy = failCacheWriteOnce();
    const saved = await useLibraryStore.getState().saveImport(draft.value, 0);
    spy.mockRestore();
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect(await scoreOf(saved.value.id)).toBeTruthy();
    expect(useLibraryStore.getState().scores.some((s) => s.id === saved.value.id)).toBe(true);
    expect(await cached(saved.value.id)).toHaveLength(0);
    expect(recentErrorCodes()).toEqual(['storage.write']);

    const notes = await useLibraryStore.getState().expectedNotes(saved.value.id);
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual([74, 79, 79, 81, 83]);
    expect(await cached(saved.value.id)).toHaveLength(5);
  });

  it('a failed cache write on rebuild still returns the rebuilt notes and records the error', async () => {
    const draft = await prepareDraft(fileOf('a.musicxml', FIXTURES['pickup.musicxml']));
    if (!draft.ok) throw new Error('prepare failed');
    const saved = await useLibraryStore.getState().saveImport(draft.value, 0);
    if (!saved.ok) throw new Error('save failed');
    await setTranspose(saved.value.id, -1);
    const spy = failCacheWriteOnce();
    const notes = await useLibraryStore.getState().expectedNotes(saved.value.id);
    spy.mockRestore();
    expect(notes.ok && notes.value.map((n) => n.midi)).toEqual([73, 78, 78, 80, 82]);
    expect(recentErrorCodes()).toEqual(['storage.write']);
    expect(await cached(saved.value.id)).toEqual([]);
  });

  it('delete removes an import and its notes; starter songs cannot be deleted', async () => {
    const draft = await prepareDraft(fileOf('a.musicxml', FIXTURES['chords.musicxml']));
    if (!draft.ok) throw new Error('prepare failed');
    const saved = await useLibraryStore.getState().saveImport(draft.value, 0);
    if (!saved.ok) throw new Error('save failed');
    expect((await useLibraryStore.getState().remove(saved.value.id)).ok).toBe(true);
    expect(await scoreOf(saved.value.id)).toBeNull();
    expect(await cachedAt(saved.value.id, 1, 0)).toEqual([]);
    expect(useLibraryStore.getState().scores.some((s) => s.id === saved.value.id)).toBe(false);

    const starterId = Object.keys(useLibraryStore.getState().starters)[0];
    const refused = await useLibraryStore.getState().remove(starterId);
    expect(refused.ok).toBe(false);
    expect(await scoreOf(starterId)).toBeTruthy();
  });
});

describe('multi-part MusicXML import (story 27)', () => {
  /** A part with the given quarter notes (4/4, one bar per four notes). */
  const part = (id: string, steps: string[]) =>
    `<part id="${id}">${[0, 1]
      .map(
        (bar) =>
          `<measure number="${bar + 1}">${bar === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' : ''}${steps
            .slice(bar * 4, bar * 4 + 4)
            .map((s) => `<note><pitch><step>${s[0]}</step><octave>${s[1]}</octave></pitch><duration>1</duration></note>`)
            .join('')}</measure>`,
      )
      .join('')}</part>`;
  const multi = (...parts: [string, string, string[]][]) =>
    `<score-partwise><work><work-title>Nhiều bè</work-title></work><part-list>${parts
      .map(([id, name]) => `<score-part id="${id}"><part-name>${name}</part-name></score-part>`)
      .join('')}</part-list>${parts.map(([id, , steps]) => part(id, steps)).join('')}</score-partwise>`;

  it('2+ parts with notes stop at the part pick, one draft per part keeping only that part', async () => {
    const r = await prepareImport(fileOf('hai-be.musicxml', FIXTURES['two-voices.musicxml']));
    if (!r.ok || r.value.kind !== 'parts') throw new Error('expected parts');
    const { parts, fileName } = r.value.parts;
    expect(fileName).toBe('hai-be.musicxml');
    expect(parts.map((p) => [p.id, p.name, p.draft.meta.noteCount])).toEqual([
      ['P1', 'Flute', 3],
      ['P2', 'Bass', 1],
    ]);
    for (const p of parts) {
      expect(p.draft.source).toBe('musicxml');
      expect(p.draft.musicXml.match(/<part /g)).toHaveLength(1);
      expect(p.draft.musicXml).toContain(`<part id="${p.id}"`);
    }
    expect(preferredPart(parts, activeRange({ tong: 'D', holes: 6 }))?.id).toBe('P1');
  });

  it('one usable part goes straight to the preview: as stored when it is part 1, else only that part', async () => {
    const asIs = multi(['P1', 'Sáo', ['D5', 'E5', 'F5', 'G5']], ['P2', 'Trống', []]);
    const first = await prepareImport(fileOf('a.musicxml', asIs));
    expect(first.ok && first.value.kind === 'draft' && first.value.draft.musicXml).toBe(asIs);
    const second = await prepareImport(fileOf('b.musicxml', multi(['P1', 'Trống', []], ['P2', 'Sáo', ['D5', 'E5', 'F5', 'G5']])));
    if (!second.ok || second.value.kind !== 'draft') throw new Error('expected a draft');
    expect(second.value.draft.notes.map((n) => n.midi)).toEqual([74, 76, 77, 79]);
    expect(second.value.draft.musicXml).not.toContain('Trống');
  });

  it('no part with notes is import.noMelody', async () => {
    const r = await prepareImport(fileOf('c.musicxml', multi(['P1', 'A', []], ['P2', 'B', []])));
    expect(!r.ok && r.error.code).toBe('import.noMelody');
  });

  it('preferredPart: fewest notes outside the range, then the highest average pitch, then file order', () => {
    const p = (id: string, midis: number[]) => ({ id, draft: { notes: midis.map((midi) => ({ midi })) as ImportDraft['notes'] } });
    const range = { low: 74, high: 98 };
    // The piano part is higher on average but has notes the flute can't play.
    expect(preferredPart([p('piano', [60, 100, 100]), p('sao', [74, 76])], range)?.id).toBe('sao');
    // Both fit: the higher one.
    expect(preferredPart([p('low', [74, 76]), p('high', [86, 88])], range)?.id).toBe('high');
    // A tie: the first.
    expect(preferredPart([p('a', [80]), p('b', [80])], range)?.id).toBe('a');
    // No known range: the highest average pitch.
    expect(preferredPart([p('bass', [48]), p('flute', [76])], null)?.id).toBe('flute');
    expect(preferredPart([], range)).toBeNull();
  });
});
