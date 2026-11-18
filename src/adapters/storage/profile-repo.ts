import type { AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { validateInstrumentProfile, type InstrumentProfile } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

export type ProfileRepo = {
  /** Every stored profile that passes the schema; invalid rows are skipped. */
  list(): Promise<Result<InstrumentProfile[], AppError>>;
  /** Validates against the core schema before writing (AD-8). */
  put(profile: InstrumentProfile): Promise<Result<InstrumentProfile, AppError>>;
  remove(id: string): Promise<Result<void, AppError>>;
};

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
