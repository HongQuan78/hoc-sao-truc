import { create } from 'zustand';
import { createSettingsRepo } from '../../adapters/storage/settings-repo';
import { appError, type AppError } from '../../core/errors';
import { err, type Result } from '../../core/result';
import { DEFAULT_SETTINGS, type Settings } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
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

/** Mirror of the single Settings record. Mutated only through these actions. */
export const useSettingsStore = create<SettingsState>()((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  hydrate: (settings) => set({ settings, loaded: true }),
  update: async (patch) => {
    const db = useStorageStore.getState().db;
    if (!db) {
      recordErrorCode('storage.write');
      return err(appError('storage.write', 'no database'));
    }
    const next: Settings = { ...get().settings, ...patch };
    const r = await createSettingsRepo(db).put(next);
    if (!r.ok) {
      recordErrorCode(r.error.code);
      return r;
    }
    set({ settings: r.value });
    return r;
  },
  setActiveProfile: (id) => get().update({ activeProfileId: id }),
}));
