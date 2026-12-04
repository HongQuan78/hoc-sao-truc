import { useCallback, useRef, useState } from 'react';
import type { AppError } from '../../core/errors';
import type { Settings } from '../../core/schemas';
import { useSettingsStore, type SettingsPatch } from './settings-store';

/** A patch computed from the settings current when the write runs, so queued taps compose. */
export type SettingsChange = (current: Settings) => SettingsPatch;

export type SettingsWriter = {
  /** Queues a write; it starts from the result of the previous one. */
  write: (change: SettingsChange) => Promise<void>;
  /** The last failed write's error, cleared when the next write is queued. */
  error: AppError | null;
};

/**
 * Queued Settings writer for controls that change Settings (AD-4). Writes run
 * one after another through `useSettingsStore.update`; a failed write leaves
 * the store (and so the control) on the stored value and sets `error`.
 */
export function useSettingsWriter(): SettingsWriter {
  const [error, setError] = useState<AppError | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const write = useCallback((change: SettingsChange) => {
    setError(null);
    const next = queue.current.then(async () => {
      const store = useSettingsStore.getState();
      const r = await store.update(change(store.settings));
      setError(r.ok ? null : r.error);
    });
    queue.current = next;
    return next;
  }, []);

  return { write, error };
}
