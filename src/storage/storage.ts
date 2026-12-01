export interface StorageInfo {
  /** Bytes used by this app (IndexedDB, caches …), if the browser reports it. */
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
  supported: boolean;
}

export async function getStorageInfo(): Promise<StorageInfo> {
  const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storage) return { usage: null, quota: null, persisted: null, supported: false };
  const [estimate, persisted] = await Promise.all([
    storage.estimate?.().catch(() => undefined),
    storage.persisted?.().catch(() => null) ?? Promise.resolve(null),
  ]);
  return {
    usage: estimate?.usage ?? null,
    quota: estimate?.quota ?? null,
    persisted: persisted ?? null,
    supported: typeof storage.persist === 'function',
  };
}

/**
 * Asks the browser to exempt our data from automatic eviction. Chrome decides
 * without a prompt (installed apps and engaged sites are granted).
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = navigator.storage;
    if (!storage?.persist) return false;
    if (await storage.persisted?.()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}
