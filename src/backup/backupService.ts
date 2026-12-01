import { db } from '../db/db';
import type { Book } from '../db/types';
import { BACKUP_EXTENSION, BackupError, writeBackup, type BackupSource, type ParsedBackup } from './format';

const SETTINGS_PREFIX = 'folio.';

function readSettings(): Record<string, string> {
  const settings: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(SETTINGS_PREFIX)) settings[key] = localStorage.getItem(key) ?? '';
    }
  } catch {
    // Storage unavailable – backup without preferences.
  }
  return settings;
}

/** Collects the complete library (books, PDFs, covers, bookmarks, collections, statistics, preferences). */
export async function createBackup(onProgress?: (done: number, total: number) => void): Promise<{ blob: Blob; books: number }> {
  const [books, collections, bookmarks, readingDays] = await Promise.all([
    db.books.toArray(),
    db.collections.toArray(),
    db.bookmarks.toArray(),
    db.readingDays.toArray(),
  ]);
  const entries: BackupSource['books'] = [];
  for (const [index, book] of books.entries()) {
    onProgress?.(index, books.length);
    // IndexedDB returns disk-backed blobs; nothing is copied into memory here.
    const [file, cover] = await Promise.all([db.files.get(book.id), db.covers.get(book.id)]);
    if (!file) continue;
    entries.push({ book, file: file.blob, cover: cover ? { blob: cover.blob, custom: cover.custom } : null });
  }
  onProgress?.(books.length, books.length);
  const blob = writeBackup({ createdAt: Date.now(), books: entries, collections, bookmarks, readingDays, settings: readSettings() });
  return { blob, books: entries.length };
}

export function backupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `readmehard-sicherung-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}${BACKUP_EXTENSION}`;
}

export type RestoreMode = 'replace' | 'merge';

export interface RestoreResult {
  booksAdded: number;
  booksSkipped: number;
  bookmarks: number;
  collections: number;
}

/** Older backups may lack newer fields. */
function normalizeBook(book: Book): Book {
  return {
    ...book,
    favorite: book.favorite ?? false,
    collectionIds: Array.isArray(book.collectionIds) ? book.collectionIds : [],
    readingTimeMs: book.readingTimeMs ?? 0,
  };
}

/**
 * Restores a validated backup.
 * - replace: the current library is cleared first and preferences are restored.
 * - merge: only books, bookmarks, collections and statistics that are missing are added.
 */
export async function restoreBackup(
  backup: ParsedBackup,
  mode: RestoreMode,
  onProgress?: (done: number, total: number) => void,
): Promise<RestoreResult> {
  const { manifest } = backup;
  const result: RestoreResult = { booksAdded: 0, booksSkipped: 0, bookmarks: 0, collections: 0 };

  if (mode === 'replace') {
    await db.transaction('rw', [db.books, db.files, db.covers, db.bookmarks, db.collections, db.readingDays, db.pageBoxes], async () => {
      await Promise.all([
        db.books.clear(),
        db.files.clear(),
        db.covers.clear(),
        db.bookmarks.clear(),
        db.collections.clear(),
        db.readingDays.clear(),
        db.pageBoxes.clear(),
      ]);
    });
  }

  // Books one at a time: bounded transaction size and visible progress.
  const total = manifest.books.length;
  for (const [index, entry] of manifest.books.entries()) {
    onProgress?.(index, total);
    const book = normalizeBook(entry.book);
    if (mode === 'merge') {
      const exists = (await db.books.get(book.id)) ?? (await db.books.where('hash').equals(book.hash).first());
      if (exists) {
        result.booksSkipped++;
        continue;
      }
    }
    await db.transaction('rw', db.books, db.files, db.covers, async () => {
      await db.books.put(book);
      await db.files.put({ bookId: book.id, blob: backup.blob(entry.file) });
      if (entry.cover) await db.covers.put({ bookId: book.id, blob: backup.blob(entry.cover), custom: entry.cover.custom });
    });
    result.booksAdded++;
  }
  onProgress?.(total, total);

  await db.transaction('rw', [db.books, db.bookmarks, db.collections, db.readingDays], async () => {
    const existingCollections = new Set(await db.collections.toCollection().primaryKeys());
    const newCollections = manifest.collections.filter((c) => !existingCollections.has(c.id));
    await db.collections.bulkPut(newCollections);
    result.collections = newCollections.length;

    const bookIds = new Set(await db.books.toCollection().primaryKeys());
    const existingBookmarks = new Set(await db.bookmarks.toCollection().primaryKeys());
    const newBookmarks = manifest.bookmarks.filter((b) => bookIds.has(b.bookId) && !existingBookmarks.has(b.id));
    await db.bookmarks.bulkPut(newBookmarks);
    result.bookmarks = newBookmarks.length;

    for (const day of manifest.readingDays) {
      const existing = await db.readingDays.get([day.bookId, day.day]);
      // Merging keeps the larger value, so restoring the same backup twice never double-counts.
      await db.readingDays.put(existing ? { ...day, ms: Math.max(existing.ms, day.ms), pages: Math.max(existing.pages, day.pages) } : day);
    }
  });

  if (mode === 'replace') {
    try {
      for (const [key, value] of Object.entries(manifest.settings)) {
        if (key.startsWith(SETTINGS_PREFIX)) localStorage.setItem(key, value);
      }
    } catch {
      // Preferences are optional.
    }
  }

  return result;
}

/** Checks whether the backup is likely to fit into the remaining browser storage. */
export async function checkSpace(backup: ParsedBackup): Promise<void> {
  const estimate = await navigator.storage?.estimate?.().catch(() => undefined);
  if (!estimate?.quota) return;
  const free = estimate.quota - (estimate.usage ?? 0);
  if (backup.size > free) {
    throw new BackupError('Nicht genügend Speicherplatz für diese Sicherung.');
  }
}
