import type { AppError } from '../errors';
import type { Result } from '../result';
import type { InstrumentProfile } from '../schemas';

/** InstrumentProfile rows (AD-8). */
export interface ProfileRepo {
  /** Every stored profile that passes the schema; invalid rows are skipped. */
  list(): Promise<Result<InstrumentProfile[], AppError>>;
  /** Validates against the core schema before writing. */
  put(profile: InstrumentProfile): Promise<Result<InstrumentProfile, AppError>>;
  remove(id: string): Promise<Result<void, AppError>>;
}
