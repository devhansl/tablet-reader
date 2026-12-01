import { useEffect, useState } from 'react';
import { db } from '../db/db';

/** Loads a cover blob from IndexedDB and exposes it as an object URL. */
export function useCoverUrl(bookId: string, version: number): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    void db.covers.get(bookId).then((cover) => {
      if (cancelled || !cover) return;
      objectUrl = URL.createObjectURL(cover.blob);
      setUrl(objectUrl);
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [bookId, version]);

  return url;
}
