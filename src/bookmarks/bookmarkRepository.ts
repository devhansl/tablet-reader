import { db } from '../db/db';
import type { Bookmark } from '../db/types';
import { createId } from '../library/importBooks';

export async function addBookmark(bookId: string, page: number, title = ''): Promise<Bookmark> {
  const now = Date.now();
  const bookmark: Bookmark = {
    id: createId(),
    bookId,
    page,
    title: title.trim() || `Seite ${page}`,
    note: '',
    createdAt: now,
    updatedAt: now,
  };
  await db.bookmarks.add(bookmark);
  return bookmark;
}

export async function updateBookmark(id: string, patch: { title?: string; note?: string }): Promise<void> {
  const current = await db.bookmarks.get(id);
  if (!current) throw new Error('Lesezeichen nicht gefunden.');
  await db.bookmarks.update(id, {
    title: patch.title !== undefined ? patch.title.trim() || `Seite ${current.page}` : current.title,
    note: patch.note !== undefined ? patch.note.trim() : current.note,
    updatedAt: Date.now(),
  });
}

export async function deleteBookmark(id: string): Promise<void> {
  await db.bookmarks.delete(id);
}

/** Adds a bookmark for `page`, or removes the existing bookmarks on the visible pages. */
export async function toggleBookmark(bookId: string, page: number, visiblePages: readonly number[]): Promise<'added' | 'removed'> {
  const existing = await db.bookmarks
    .where('bookId')
    .equals(bookId)
    .filter((b) => visiblePages.includes(b.page))
    .toArray();
  if (existing.length > 0) {
    await db.bookmarks.bulkDelete(existing.map((b) => b.id));
    return 'removed';
  }
  await addBookmark(bookId, page);
  return 'added';
}

export function sortBookmarks(bookmarks: readonly Bookmark[]): Bookmark[] {
  return [...bookmarks].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
}
