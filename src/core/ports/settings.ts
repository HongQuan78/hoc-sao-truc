import type { AppError } from '../errors';
import type { Result } from '../result';
import type { DeviceSettings, Settings } from '../schemas';

/** The synced Settings row (CAP-13): everything except the per-device values. */
export interface SyncedSettingsRepo {
  /** The stored record merged over the defaults (deep for `naming`); the defaults when nothing is stored. */
  get(): Promise<Result<Settings, AppError>>;
  /** Validates against the core schema before writing. */
  put(settings: Settings): Promise<Result<Settings, AppError>>;
}

/** The per-device row (AD-8): always local, in every data mode, never sent to the server. */
export interface DeviceSettingsRepo {
  /** The stored row merged over the defaults; the defaults when nothing is stored. */
  get(): Promise<Result<DeviceSettings, AppError>>;
  /** Validates against the core schema before writing. */
  put(device: DeviceSettings): Promise<Result<DeviceSettings, AppError>>;
}
