import { create } from 'zustand';

export type UpdateServiceWorker = (reloadPage?: boolean) => Promise<void>;

export type PwaState = {
  /** A new service worker is installed and waiting. */
  needRefresh: boolean;
  /**
   * True while a practice run is active; the update banner is suppressed
   * meanwhile (AD-15). Nothing sets it yet.
   */
  practiceActive: boolean;
  /** True while a lesson is open; the update toast waits meanwhile (AD-15). */
  lessonActive: boolean;
  dismissed: boolean;
  updateSW: UpdateServiceWorker | null;
  setNeedRefresh: (updateSW: UpdateServiceWorker) => void;
  setPracticeActive: (active: boolean) => void;
  setLessonActive: (active: boolean) => void;
  dismiss: () => void;
  /** Activates the waiting worker and reloads. Only ever called from a learner tap. */
  applyUpdate: () => Promise<void>;
};

export const usePwaStore = create<PwaState>()((set, get) => ({
  needRefresh: false,
  practiceActive: false,
  lessonActive: false,
  dismissed: false,
  updateSW: null,
  setNeedRefresh: (updateSW) => set({ needRefresh: true, dismissed: false, updateSW }),
  setPracticeActive: (practiceActive) => set({ practiceActive }),
  setLessonActive: (lessonActive) => set({ lessonActive }),
  dismiss: () => set({ dismissed: true }),
  applyUpdate: async () => {
    await get().updateSW?.(true);
  },
}));

/** The update toast shows: a worker is waiting, not dismissed, and no run or lesson is active. */
export const selectShowUpdateToast = (s: PwaState): boolean =>
  s.needRefresh && !s.practiceActive && !s.lessonActive && !s.dismissed;
