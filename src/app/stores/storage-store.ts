import { create } from 'zustand';
import type { AppError } from '../../core/errors';
import type { FlutePracticeDb } from '../../adapters/storage/db';

export type StorageState = {
  db: FlutePracticeDb | null;
  /** Set on `blocked` / `versionchange` / open failure; the shell shows a reload prompt. */
  issue: AppError | null;
  setDb: (db: FlutePracticeDb | null) => void;
  setIssue: (issue: AppError | null) => void;
};

export const useStorageStore = create<StorageState>()((set) => ({
  db: null,
  issue: null,
  setDb: (db) => set({ db }),
  setIssue: (issue) => set({ issue }),
}));
