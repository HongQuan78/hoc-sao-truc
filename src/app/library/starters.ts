/**
 * Starter songs → `starter:<slug>` Scores (AD-8, AD-9). A song is (re)written
 * only when its contentVersion differs from the stored one; the learner's
 * transpose, the original import time and all practice history are kept.
 */
import { parseXmlTree } from '../../adapters/score/xml-tree';
import type { FlutePracticeDb } from '../../adapters/storage/db';
import { createExpectedNoteRepo } from '../../adapters/storage/expected-note-repo';
import { createScoreRepo } from '../../adapters/storage/score-repo';
import { appError, type AppError } from '../../core/errors';
import { parseScore, PARSER_VERSION, toExpectedNotes } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import { starterScoreId, type Score, type SongContent } from '../../core/schemas';

/** Upserts one starter song. Returns the stored Score (new or unchanged). */
export async function upsertStarter(db: FlutePracticeDb, song: SongContent, now = Date.now()): Promise<Result<Score, AppError>> {
  const scores = createScoreRepo(db);
  const id = starterScoreId(song.slug);
  const existing = await scores.get(id);
  if (!existing.ok) return existing;
  if (existing.value && existing.value.contentVersion === song.contentVersion) return ok(existing.value);

  const tree = parseXmlTree(song.musicXml);
  if (!tree.ok) return err(appError('content.schema', `${song.slug}: ${tree.error.detail ?? ''}`));
  const parsed = parseScore(tree.value, song.slug);
  if (!parsed.ok) return err(appError('content.schema', `${song.slug}: ${parsed.error.detail ?? ''}`));

  const { meta, notes } = parsed.value;
  const transpose = existing.value?.transpose ?? 0;
  // Drop the old content's cache first: if a later step fails, the next boot retries
  // and never serves stale notes under an unchanged key.
  const notesRepo = createExpectedNoteRepo(db);
  const cleared = await notesRepo.removeForScore(id);
  if (!cleared.ok) return cleared;
  const stored = await scores.put({
    id,
    title: song.title,
    source: 'starter',
    musicXml: song.musicXml,
    transpose,
    originalTempoBpm: meta.tempoBpm,
    timeSignature: meta.timeSignature,
    keyFifths: meta.keyFifths,
    importedAt: existing.value?.importedAt ?? now,
    contentVersion: song.contentVersion,
  });
  if (!stored.ok) return stored;
  const cached = await notesRepo.replace(
    { scoreId: id, transpose, parserVersion: PARSER_VERSION },
    toExpectedNotes(id, transpose, notes),
  );
  return cached.ok ? stored : cached;
}
