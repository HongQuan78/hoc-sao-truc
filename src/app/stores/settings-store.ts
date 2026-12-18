import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import { type Result } from '../../core/result';
import { DEFAULT_SETTINGS, type Settings } from '../../core/schemas';
import { data } from '../data';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { reportSaveFailed } from '../toast/save-failed';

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
 * One write of the patched record. Never throws, so the queue keeps moving; a
 * failed write raises the save-failed toast, whose "Thử lại" re-runs this patch.
 * A write dropped by a data-mode switch (`auth.sessionChanged`) is not toasted.
 */
async function persist(patch: SettingsPatch): Promise<Result<Settings, AppError>> {
  const next: Settings = { ...useSettingsStore.getState().settings, ...patch };
  const r = await data.run((repos) => repos.settings.put(next));
  if (!r.ok) {
    recordErrorCode(r.error.code);
    if (r.error.code === 'storage.write') reportSaveFailed(() => useSettingsStore.getState().update(patch));
    return r;
  }
  useSettingsStore.setState({ settings: r.value });
  return r;
}
