import { create } from 'zustand';
import { createProfileRepo, type ProfileRepo } from '../../adapters/storage/profile-repo';
import { appError, type AppError } from '../../core/errors';
import { clampA4 } from '../../core/music';
import { DEFAULT_A4_HZ } from '../../core/pitch';
import { err, ok, type Err, type Result } from '../../core/result';
import type { HoleCount, InstrumentProfile, Settings } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { reportSaveFailed } from '../toast/save-failed';
import { useSettingsStore } from './settings-store';
import { useStorageStore } from './storage-store';

export type NewProfile = { name: string; tong: string; holes: HoleCount };

export type ProfileState = {
  profiles: InstrumentProfile[];
  /** True once the stored profiles have been read (or storage failed to open). */
  loaded: boolean;
  hydrate: (profiles: InstrumentProfile[]) => void;
  /** Creates a profile at A4 440 and (unless told otherwise) makes it active. */
  create: (input: NewProfile, opts?: { activate?: boolean }) => Promise<Result<InstrumentProfile, AppError>>;
  rename: (id: string, name: string) => Promise<Result<InstrumentProfile, AppError>>;
  /** A4 is owned by the profile (AD-4); clamped to 438–445 Hz in 0.5 Hz steps. */
  setA4: (id: string, a4Hz: number) => Promise<Result<InstrumentProfile, AppError>>;
  /**
   * Moves A4 by `deltaHz` from the latest stored value. Steps are queued, so
   * quick repeated taps each count even while an earlier write is in flight.
   */
  stepA4: (id: string, deltaHz: number) => Promise<Result<InstrumentProfile, AppError>>;
  /** Activates through Settings.activeProfileId (AD-4). */
  activate: (id: string) => Promise<Result<void, AppError>>;
  /** The last profile can't be deleted; deleting the active one activates another. */
  remove: (id: string) => Promise<Result<void, AppError>>;
};

const byName = (a: InstrumentProfile, b: InstrumentProfile) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id);

function repo(): Result<ProfileRepo, AppError> {
  const db = useStorageStore.getState().db;
  return db ? ok(createProfileRepo(db)) : err(appError('storage.write', 'no database'));
}

function failed<T>(r: Result<T, AppError>): r is Err<AppError> {
  if (!r.ok) recordErrorCode(r.error.code);
  return !r.ok;
}

export const useProfileStore = create<ProfileState>()((set, get) => {
  /** A failed write raises the save-failed toast; its "Thử lại" writes the same row again. */
  async function write(profile: InstrumentProfile): Promise<Result<InstrumentProfile, AppError>> {
    const rp = repo();
    const r = rp.ok ? await rp.value.put(profile) : rp;
    if (failed(r)) {
      if (r.error.code === 'storage.write') reportSaveFailed(() => write(profile));
      return r;
    }
    set({ profiles: [...get().profiles.filter((p) => p.id !== r.value.id), r.value].sort(byName) });
    return r;
  }

  async function patch(id: string, change: Partial<Omit<InstrumentProfile, 'id'>>) {
    const current = get().profiles.find((p) => p.id === id);
    if (!current) return err(appError('storage.write', `no profile ${id}`));
    return write({ ...current, ...change });
  }

  let a4Queue: Promise<unknown> = Promise.resolve();

  return {
    profiles: [],
    loaded: false,
    hydrate: (profiles) => set({ profiles: [...profiles].sort(byName), loaded: true }),
    create: async ({ name, tong, holes }, opts = {}) => {
      const created = await write({
        id: crypto.randomUUID(),
        name: name.trim(),
        fluteType: 'sao-truc',
        tong,
        holes,
        a4Hz: DEFAULT_A4_HZ,
      });
      if (!created.ok || opts.activate === false) return created;
      const active = await useSettingsStore.getState().setActiveProfile(created.value.id);
      return active.ok ? created : active;
    },
    rename: (id, name) => patch(id, { name: name.trim() }),
    setA4: (id, a4Hz) => patch(id, { a4Hz: clampA4(a4Hz) }),
    stepA4: (id, deltaHz) => {
      const next = a4Queue.then(() => {
        const current = get().profiles.find((p) => p.id === id);
        return current ? patch(id, { a4Hz: clampA4(current.a4Hz + deltaHz) }) : patch(id, {});
      });
      a4Queue = next;
      return next;
    },
    activate: async (id) => {
      if (!get().profiles.some((p) => p.id === id)) return err(appError('storage.write', `no profile ${id}`));
      const r = await useSettingsStore.getState().setActiveProfile(id);
      return r.ok ? ok(undefined) : r;
    },
    remove: async (id) => {
      const { profiles } = get();
      if (profiles.length <= 1) return err(appError('storage.write', 'the last profile cannot be deleted'));
      const rp = repo();
      if (failed(rp)) {
        if (rp.error.code === 'storage.write') reportSaveFailed(() => get().remove(id));
        return rp;
      }
      const settings = useSettingsStore.getState();
      const rest = profiles.filter((p) => p.id !== id);
      // Move the active pointer first so it never points at a deleted profile.
      if (settings.settings.activeProfileId === id) {
        const moved = await settings.setActiveProfile(rest[0].id);
        if (failed(moved)) {
          // Replaces the settings toast (same key): its retry must redo the whole delete, not just the pointer.
          if (moved.error.code === 'storage.write') reportSaveFailed(() => get().remove(id));
          return moved;
        }
      }
      const r = await rp.value.remove(id);
      if (failed(r)) {
        if (r.error.code === 'storage.write') reportSaveFailed(() => get().remove(id));
        return r;
      }
      set({ profiles: rest });
      return ok(undefined);
    },
  };
});

/** The active profile, or null when none exists (AD-4: Settings owns the pointer). */
export function selectActiveProfile(profiles: readonly InstrumentProfile[], settings: Settings): InstrumentProfile | null {
  return profiles.find((p) => p.id === settings.activeProfileId) ?? null;
}

/** Hook form of `selectActiveProfile`. */
export function useActiveProfile(): InstrumentProfile | null {
  const profiles = useProfileStore((s) => s.profiles);
  const activeId = useSettingsStore((s) => s.settings.activeProfileId);
  return profiles.find((p) => p.id === activeId) ?? null;
}
