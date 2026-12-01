import { useEffect, useState } from 'react';
import { db } from '../db/db';

/**
 * Cover object URLs kept for the session: coming back from a book, the library shows its covers
 * at once instead of reading them from the database again.
 */
const urls = new Map<string, string>();
const MAX_COVERS = 300;

const keyOf = (bookId: string, version: number) => `${bookId}:${version}`;

/** Loads a cover blob from IndexedDB once and exposes it as an object URL. */
export function useCoverUrl(bookId: string, version: number): string | null {
  const [url, setUrl] = useState<string | null>(() => urls.get(keyOf(bookId, version)) ?? null);

  useEffect(() => {
    const key = keyOf(bookId, version);
    const known = urls.get(key);
    if (known) {
      setUrl(known);
      return;
    }
    setUrl(null);
    let cancelled = false;
    void db.covers.get(bookId).then((cover) => {
      if (!cover) return;
      // Older versions of this cover are no longer needed.
      for (const [k, u] of urls) {
        if (k.startsWith(`${bookId}:`) && k !== key) {
          URL.revokeObjectURL(u);
          urls.delete(k);
        }
      }
      const objectUrl = urls.get(key) ?? URL.createObjectURL(cover.blob);
      urls.set(key, objectUrl);
      while (urls.size > MAX_COVERS) {
        const [oldest, u] = urls.entries().next().value!;
        URL.revokeObjectURL(u);
        urls.delete(oldest);
      }
      if (!cancelled) setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [bookId, version]);

  return url;
}
