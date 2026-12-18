import type { AppError } from '../../core/errors';
import type { DeviceSettingsRepo } from '../../core/ports';
import { err, ok, type Result } from '../../core/result';
import { isRecord } from '../../core/schemas/validate';
import { DEFAULT_DEVICE_SETTINGS, DEVICE_SETTINGS_ID, validateDeviceSettings, type DeviceSettings } from '../../core/schemas';
import { toStorageError, toWriteError, type FlutePracticeDb } from './db';

/** A stored row over `DEFAULT_DEVICE_SETTINGS`, so a field added later reads as its default. */
export function deviceWithDefaults(row: unknown): unknown {
  return isRecord(row) ? { ...DEFAULT_DEVICE_SETTINGS, ...row } : row;
}

/** The per-device row (AD-8): IndexedDB in every data mode, never sent anywhere. */
export function createDeviceSettingsRepo(db: FlutePracticeDb): DeviceSettingsRepo {
  return {
    async get() {
      try {
        const row = await db.DeviceSettings.get(DEVICE_SETTINGS_ID);
        return row === undefined ? ok(DEFAULT_DEVICE_SETTINGS) : validateDeviceSettings(deviceWithDefaults(row));
      } catch (e) {
        return err(toStorageError(e));
      }
    },
    async put(device: DeviceSettings): Promise<Result<DeviceSettings, AppError>> {
      const valid = validateDeviceSettings(device);
      if (!valid.ok) return valid;
      try {
        await db.DeviceSettings.put(valid.value);
        return valid;
      } catch (e) {
        return err(toWriteError(e));
      }
    },
  };
}
