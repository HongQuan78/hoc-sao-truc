import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import { type Result } from '../../core/result';
import { DEFAULT_DEVICE_SETTINGS, type DeviceSettings } from '../../core/schemas';
import { data } from '../data';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { reportSaveFailed } from '../toast/save-failed';

export type DevicePatch = Partial<Omit<DeviceSettings, 'id'>>;

export type DeviceSettingsState = {
  device: DeviceSettings;
  /** True once the stored row (or the defaults) has been read. */
  loaded: boolean;
  hydrate: (device: DeviceSettings) => void;
  /**
   * Validates and persists the patched row through `DeviceSettingsRepo` (local
   * in every data mode, AD-8), then updates the store. On failure the store is unchanged.
   */
  update: (patch: DevicePatch) => Promise<Result<DeviceSettings, AppError>>;
};

/** Writes run one after another, each from the result of the last. */
let updates: Promise<unknown> = Promise.resolve();

/** Mirror of the per-device row (mic and tap offsets, hint flags, lastSignedIn). */
export const useDeviceSettingsStore = create<DeviceSettingsState>()((set) => ({
  device: DEFAULT_DEVICE_SETTINGS,
  loaded: false,
  hydrate: (device) => set({ device, loaded: true }),
  update: (patch) => {
    const run = updates.then(() => persist(patch));
    updates = run;
    return run;
  },
}));

/** One write; a failed write raises the save-failed toast, whose "Thử lại" re-runs this patch. */
async function persist(patch: DevicePatch): Promise<Result<DeviceSettings, AppError>> {
  const next: DeviceSettings = { ...useDeviceSettingsStore.getState().device, ...patch };
  const r = await data.run((repos) => repos.device.put(next));
  if (!r.ok) {
    recordErrorCode(r.error.code);
    if (r.error.code === 'storage.write') reportSaveFailed(() => useDeviceSettingsStore.getState().update(patch));
    return r;
  }
  useDeviceSettingsStore.setState({ device: r.value });
  return r;
}
