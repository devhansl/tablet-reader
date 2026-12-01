import { db } from '../db/db';
import type { Book, ReaderSettings } from '../db/types';

export async function updateBookMeta(id: string, meta: { title: string; author: string }): Promise<void> {
  const title = meta.title.trim();
  if (!title) throw new Error('Der Titel darf nicht leer sein.');
  await db.books.update(id, { title, author: meta.author.trim(), updatedAt: Date.now() });
}

export async function setCover(id: string, blob: Blob, custom: boolean): Promise<void> {
  await db.transaction('rw', db.books, db.covers, async () => {
    const book = await db.books.get(id);
    if (!book) throw new Error('Buch nicht gefunden.');
    await db.covers.put({ bookId: id, blob, custom });
    await db.books.update(id, { coverVersion: book.coverVersion + 1, updatedAt: Date.now() });
  });
}

export async function deleteBook(id: string): Promise<void> {
  // Reading history (readingDays) is kept so statistics stay complete.
  await db.transaction('rw', [db.books, db.files, db.covers, db.bookmarks, db.pageBoxes], async () => {
    await db.books.delete(id);
    await db.files.delete(id);
    await db.covers.delete(id);
    await db.bookmarks.where('bookId').equals(id).delete();
    await db.pageBoxes.where('bookId').equals(id).delete();
  });
}

export async function getBookFile(id: string): Promise<Blob | undefined> {
  return (await db.files.get(id))?.blob;
}

/** Stores the reading position. `lastVisiblePage` drives the progress value. */
export async function saveReadingPosition(
  id: string,
  currentPage: number,
  lastVisiblePage: number,
  pageCount: number,
): Promise<void> {
  const progress = pageCount > 0 ? Math.min(1, Math.max(0, lastVisiblePage / pageCount)) : 0;
  const now = Date.now();
  await db.books.update(id, { currentPage, progress, lastOpenedAt: now, updatedAt: now });
}

export async function saveReaderSettings(id: string, reader: ReaderSettings): Promise<void> {
  await db.books.update(id, { reader } satisfies Partial<Book>);
}
