/**
 * Read-only views of `navigator.storage` for Settings → "Dữ liệu & giới thiệu"
 * (story 33). Every helper resolves to a state union and never throws: a
 * missing API, a rejection or a refusal is a state, not an error.
 * (`requestPersistentStorage` in persist.ts stays the once-per-load boot ask.)
 */

/** Storage used by this origin, or `unknown` when the browser does not say. */
export type StorageUsage = { kind: 'known'; usage: number; quota: number } | { kind: 'unknown' };

/** Whether this origin's storage is exempt from eviction. */
export type PersistState = 'on' | 'off' | 'unsupported';

/** The outcome of asking for persistent storage. */
export type PersistRequest = 'on' | 'denied' | 'unsupported';

type Storage = Partial<Pick<StorageManager, 'estimate' | 'persisted' | 'persist'>> | undefined;

const defaultStorage = (): Storage => globalThis.navigator?.storage;

export async function readStorageUsage(storage: Storage = defaultStorage()): Promise<StorageUsage> {
  try {
    if (!storage?.estimate) return { kind: 'unknown' };
    const { usage, quota } = await storage.estimate();
    if (typeof usage !== 'number' || !Number.isFinite(usage) || usage < 0) return { kind: 'unknown' };
    return { kind: 'known', usage, quota: typeof quota === 'number' && Number.isFinite(quota) && quota > 0 ? quota : 0 };
  } catch {
    return { kind: 'unknown' };
  }
}

export async function readPersistState(storage: Storage = defaultStorage()): Promise<PersistState> {
  try {
    if (!storage?.persisted || !storage.persist) return 'unsupported';
    return (await storage.persisted()) ? 'on' : 'off';
  } catch {
    return 'unsupported';
  }
}

export async function requestPersist(storage: Storage = defaultStorage()): Promise<PersistRequest> {
  try {
    if (!storage?.persist) return 'unsupported';
    return (await storage.persist()) ? 'on' : 'denied';
  } catch {
    return 'denied';
  }
}
