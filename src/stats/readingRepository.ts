import { db } from '../db/db';
import { dayKey } from './stats';

/** Adds active reading time and newly viewed pages to today's record and the book total. */
export async function recordReading(bookId: string, ms: number, pages: number, at = Date.now()): Promise<void> {
  if (ms <= 0 && pages <= 0) return;
  const day = dayKey(at);
  await db.transaction('rw', db.readingDays, db.books, async () => {
    const existing = await db.readingDays.get([bookId, day]);
    await db.readingDays.put({
      bookId,
      day,
      ms: (existing?.ms ?? 0) + Math.max(0, ms),
      pages: (existing?.pages ?? 0) + Math.max(0, pages),
    });
    const book = await db.books.get(bookId);
    if (book) await db.books.update(bookId, { readingTimeMs: book.readingTimeMs + Math.max(0, ms) });
  });
}
