import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';

/** Last results, kept for the session and as a small snapshot across app starts. */
const memory = new Map<string, unknown>();
// Not 'liesl.': those preferences go into backups, snapshots must not.
const PREFIX = 'liesl-snapshot.';

function readSnapshot<T>(key: string): T | undefined {
  if (memory.has(key)) return memory.get(key) as T;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}

function writeSnapshot(key: string, value: unknown) {
  memory.set(key, value);
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Too large or unavailable: the in-memory copy still helps within the session.
  }
}

/**
 * A live database query that shows its last known result at once. When the device's
 * storage is busy (e.g. right after leaving a book), the library and bookmarks appear
 * immediately and update as soon as the database answers.
 */
export function useCachedLiveQuery<T>(key: string, query: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const live = useLiveQuery(query, deps);
  const [cached] = useState(() => readSnapshot<T>(key));
  useEffect(() => {
    if (live !== undefined) writeSnapshot(key, live);
  }, [key, live]);
  return live ?? cached;
}

