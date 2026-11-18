import { create } from 'zustand';
import { DEFAULT_SETTINGS, type Settings } from '../../core/schemas';

export type SettingsState = {
  settings: Settings;
  /** True once the stored record (or the defaults) has been read from the repository. */
  loaded: boolean;
  hydrate: (settings: Settings) => void;
};

/**
 * Read-only mirror of the single Settings record. Story 1 only reads the
 * defaults; editing arrives with the Settings screen (story 15).
 */
export const useSettingsStore = create<SettingsState>()((set) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  hydrate: (settings) => set({ settings, loaded: true }),
}));
