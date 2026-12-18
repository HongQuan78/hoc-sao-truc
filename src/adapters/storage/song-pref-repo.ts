import type { SongPrefPatch, SongPrefRepo } from '../../core/ports';
import { err, ok } from '../../core/result';
import { validateSongPref, type SongPref } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** The port, re-exported for the adapter tests. */
export type { SongPrefPatch, SongPrefRepo };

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
