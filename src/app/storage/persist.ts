/**
 * Asks the browser to keep our storage out of eviction (AD-8), once per page
 * load, on the first import or first finished session. Never throws; a
 * missing API or a refusal is fine.
 */
let requested = false;

export async function requestPersistentStorage(storage: StorageManager | undefined = globalThis.navigator?.storage): Promise<boolean> {
  if (requested) return false;
  requested = true;
  try {
    if (!storage?.persist) return false;
    if (await storage.persisted?.()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}

/** Test hook: forget that we already asked. */
export function resetPersistRequest(): void {
  requested = false;
}
