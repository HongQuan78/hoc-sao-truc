import { create } from 'zustand';
import type { AppError } from '../../core/errors';

export type StorageState = {
  /** True while user data can be read and written (app/data has an adapter set). */
  ready: boolean;
  /** Set on `blocked` / `versionchange` / open failure; the shell shows a reload prompt. */
  issue: AppError | null;
  setReady: (ready: boolean) => void;
  setIssue: (issue: AppError | null) => void;
};

export const useStorageStore = create<StorageState>()((set) => ({
  ready: false,
  issue: null,
  setReady: (ready) => set({ ready }),
  setIssue: (issue) => set({ issue }),
}));
