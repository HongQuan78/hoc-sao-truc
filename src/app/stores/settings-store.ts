import { create } from 'zustand';
import { createSettingsRepo } from '../../adapters/storage/settings-repo';
import { appError, type AppError } from '../../core/errors';
import { err, type Result } from '../../core/result';
import { DEFAULT_SETTINGS, type Settings } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { reportSaveFailed } from '../toast/save-failed';
import { useStorageStore } from './storage-store';

export type SettingsPatch = Partial<Omit<Settings, 'id'>>;

export type SettingsState = {
  settings: Settings;
  /** True once the stored record (or the defaults) has been read from the repository. */
  loaded: boolean;
  hydrate: (settings: Settings) => void;
  /**
   * Validates and persists the patched record through the repository (AD-8),
   * then updates the store. On failure the store is unchanged.
   */
  update: (patch: SettingsPatch) => Promise<Result<Settings, AppError>>;
  /** The active profile is owned by Settings (AD-4). */
  setActiveProfile: (id: string | null) => Promise<Result<Settings, AppError>>;
};

/**
 * Every update() runs after the previous one settles (failed or not), so each
 * computes its record from the result of the last: concurrent writes from
 * different controls never drop each other's change.
 */
let updates: Promise<unknown> = Promise.resolve();

/** Mirror of the single Settings record. Mutated only through these actions. */
export const useSettingsStore = create<SettingsState>()((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  hydrate: (settings) => set({ settings, loaded: true }),
  update: (patch) => {
    const run = updates.then(() => persist(patch));
    updates = run;
    return run;
  },
  setActiveProfile: (id) => get().update({ activeProfileId: id }),
}));

/**
 * One write of the patched record. A thrown error becomes a Result, so the
 * queue keeps moving; a failed write raises the save-failed toast, whose
 * "Thử lại" re-runs this patch.
 */
async function persist(patch: SettingsPatch): Promise<Result<Settings, AppError>> {
  const db = useStorageStore.getState().db;
  const retry = () => useSettingsStore.getState().update(patch);
  if (!db) {
    recordErrorCode('storage.write');
    reportSaveFailed(retry);
    return err(appError('storage.write', 'no database'));
  }
  const next: Settings = { ...useSettingsStore.getState().settings, ...patch };
  let r: Result<Settings, AppError>;
  try {
    r = await createSettingsRepo(db).put(next);
  } catch (e) {
    r = err(appError('storage.write', String(e)));
  }
  if (!r.ok) {
    recordErrorCode(r.error.code);
    if (r.error.code === 'storage.write') reportSaveFailed(retry);
    return r;
  }
  useSettingsStore.setState({ settings: r.value });
  return r;
}
