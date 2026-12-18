import type { ProfileRepo } from '../../core/ports';
import { err, ok } from '../../core/result';
import { validateInstrumentProfile, type InstrumentProfile } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** The port, re-exported for the adapter tests. */
export type { ProfileRepo };

export function createProfileRepo(db: FlutePracticeDb): ProfileRepo {
  return {
    async list() {
      try {
        const rows = await db.InstrumentProfile.toArray();
        const valid: InstrumentProfile[] = [];
        for (const row of rows) {
          const r = validateInstrumentProfile(row);
          if (r.ok) valid.push(r.value);
        }
        return ok(valid);
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async put(profile) {
      const valid = validateInstrumentProfile(profile);
      if (!valid.ok) return valid;
      try {
        await db.InstrumentProfile.put(valid.value);
        return valid;
      } catch (e) {
        return err(toWriteError(e));
      }
    },
    async remove(id) {
      try {
        await db.InstrumentProfile.delete(id);
        return ok(undefined);
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
