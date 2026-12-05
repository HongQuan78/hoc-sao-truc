import type { AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { validateSongPref, type SongPref } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** The fields a learner can change; `undefined` clears that field. */
export type SongPrefPatch = Partial<Pick<SongPref, 'tempoPct' | 'hidden'>>;

export type SongPrefRepo = {
  /** Every stored preference that passes the schema; invalid rows are skipped. */
  list(): Promise<Result<SongPref[], AppError>>;
  /**
   * Reads the stored row, merges the patch, validates (AD-8) and writes it.
   * A row left with neither field is deleted. Returns the stored row, or null when deleted.
   */
  patch(scoreId: string, patch: SongPrefPatch): Promise<Result<SongPref | null, AppError>>;
};

/** Drops `undefined` fields so the stored row only carries what is set. */
function compact(pref: SongPref): SongPref {
  const out: SongPref = { scoreId: pref.scoreId };
  if (pref.tempoPct !== undefined) out.tempoPct = pref.tempoPct;
  if (pref.hidden !== undefined) out.hidden = pref.hidden;
  return out;
}

export function createSongPrefRepo(db: FlutePracticeDb): SongPrefRepo {
  return {
    async list() {
      try {
        const valid: SongPref[] = [];
        for (const row of await db.SongPref.toArray()) {
          const r = validateSongPref(row);
          if (r.ok) valid.push(r.value);
        }
        return ok(valid);
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async patch(scoreId, patch) {
      try {
        return await db.transaction('rw', db.SongPref, async () => {
          const stored = await db.SongPref.get(scoreId);
          const base = stored !== undefined && validateSongPref(stored).ok ? stored : { scoreId };
          const next = compact({ ...base, ...patch, scoreId });
          const valid = validateSongPref(next);
          if (!valid.ok) return valid;
          if (next.tempoPct === undefined && next.hidden === undefined) {
            await db.SongPref.delete(scoreId);
            return ok(null);
          }
          await db.SongPref.put(valid.value);
          return ok(valid.value);
        });
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
