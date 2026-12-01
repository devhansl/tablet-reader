import Dexie from 'dexie';
import { db, ReaderDatabase } from '../db/db';

/**
 * One-time move of an existing library from the app's previous storage name to
 * "liesl": books, PDFs, covers, bookmarks, statistics and settings. Runs before
 * the app starts; afterwards the old storage is deleted. Can be removed once
 * every device has opened Liesl once.
 */
/** The previous internal storage name – the only place it remains, needed to find old data. */
const PREVIOUS = 'folio';

const TABLES = ['books', 'covers', 'bookmarks', 'collections', 'readingDays', 'pageBoxes'] as const;

/** Old preference keys → new keys; the old standard theme id becomes "liesl". */
export function takeOverPreferences(storage: Storage = localStorage): number {
  const prefix = `${PREVIOUS}.`;
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  for (const key of keys) {
    const name = key.slice(prefix.length);
    let value = storage.getItem(key);
    if (name === 'theme' && value === 'hard') value = 'liesl';
    const target = `liesl.${name}`;
    if (value !== null && storage.getItem(target) === null && name !== 'brand') storage.setItem(target, value);
    storage.removeItem(key);
  }
  return keys.length;
}

/** Copies the old database into the new one, file by file to keep memory low, then deletes it. */
export async function takeOverLibrary(onProgress?: (done: number, total: number) => void): Promise<boolean> {
  if (typeof indexedDB === 'undefined' || !(await Dexie.exists(PREVIOUS))) return false;
  const old = new ReaderDatabase(PREVIOUS);
  await old.open();
  try {
    for (const name of TABLES) {
      const rows = await old.table(name).toArray();
      if (rows.length) await db.table(name).bulkPut(rows);
    }
    const fileKeys = (await old.files.toCollection().primaryKeys()) as string[];
    let done = 0;
    for (const key of fileKeys) {
      const file = await old.files.get(key);
      if (file) await db.files.put(file);
      onProgress?.(++done, fileKeys.length);
    }
  } finally {
    old.close();
  }
  // Only after everything is copied: a crash before this point simply repeats the copy.
  await Dexie.delete(PREVIOUS);
  if (typeof caches !== 'undefined') await caches.delete(`${PREVIOUS}-shared`);
  return true;
}
