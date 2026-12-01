import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, ReaderDatabase } from './db';
import { makeBook } from '../test/fixtures';
import { createCollection, deleteCollection, renameCollection, setBookCollections, setFavorite } from '../library/collections';
import { deleteBook } from '../library/bookRepository';
import { addBookmark, deleteBookmark, sortBookmarks, toggleBookmark, updateBookmark } from '../bookmarks/bookmarkRepository';
import { recordReading } from '../stats/readingRepository';

describe('schema migration', () => {
  it('upgrades version 1 books with the new fields', async () => {
    const name = `migration-${Math.random()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({ books: 'id, title, author, addedAt, lastOpenedAt, progress, &hash', files: 'bookId', covers: 'bookId' });
    const { favorite: _f, collectionIds: _c, readingTimeMs: _r, ...legacy } = makeBook({ id: 'old' });
    await v1.table('books').add(legacy);
    v1.close();

    const v2 = new ReaderDatabase(name);
    expect(await v2.books.get('old')).toMatchObject({ favorite: false, collectionIds: [], readingTimeMs: 0, title: legacy.title });
    v2.close();
    await Dexie.delete(name);
  });
});

describe('collections and favorites', () => {
  it('creates, renames and validates collections', async () => {
    const c = await createCollection('  Romane ');
    expect(c.name).toBe('Romane');
    await expect(createCollection('romane')).rejects.toThrow('existiert bereits');
    await expect(createCollection('  ')).rejects.toThrow();
    await renameCollection(c.id, 'Klassiker');
    expect((await db.collections.get(c.id))?.name).toBe('Klassiker');
  });

  it('assigns books and removes the reference when a collection is deleted', async () => {
    await db.books.add(makeBook({ id: 'b1' }));
    const a = await createCollection('A');
    const b = await createCollection('B');
    await setBookCollections('b1', [a.id, b.id, a.id]);
    expect((await db.books.get('b1'))?.collectionIds).toEqual([a.id, b.id]);
    expect(await db.books.where('collectionIds').equals(b.id).count()).toBe(1);

    await deleteCollection(a.id);
    expect((await db.books.get('b1'))?.collectionIds).toEqual([b.id]);
    expect(await db.collections.count()).toBe(1);
  });

  it('toggles favorites', async () => {
    await db.books.add(makeBook({ id: 'f' }));
    await setFavorite('f', true);
    expect((await db.books.get('f'))?.favorite).toBe(true);
  });
});

describe('bookmarks', () => {
  it('adds with a default title, edits name and note, deletes', async () => {
    const bm = await addBookmark('b', 12);
    expect(bm).toMatchObject({ page: 12, title: 'Seite 12', note: '' });
    await updateBookmark(bm.id, { title: ' Wichtig ', note: ' Zitat prüfen ' });
    expect(await db.bookmarks.get(bm.id)).toMatchObject({ title: 'Wichtig', note: 'Zitat prüfen' });
    await updateBookmark(bm.id, { title: '' });
    expect((await db.bookmarks.get(bm.id))?.title).toBe('Seite 12');
    await deleteBookmark(bm.id);
    expect(await db.bookmarks.count()).toBe(0);
  });

  it('toggles a bookmark for the visible pages', async () => {
    expect(await toggleBookmark('b', 4, [4, 5])).toBe('added');
    expect(await toggleBookmark('b', 4, [4, 5])).toBe('removed');
    await addBookmark('b', 5);
    expect(await toggleBookmark('b', 4, [4, 5])).toBe('removed');
    expect(await db.bookmarks.count()).toBe(0);
  });

  it('sorts by page', async () => {
    const list = [await addBookmark('b', 30), await addBookmark('b', 3)];
    expect(sortBookmarks(list).map((b) => b.page)).toEqual([3, 30]);
  });

  it('are removed together with their book', async () => {
    await db.books.add(makeBook({ id: 'gone' }));
    await addBookmark('gone', 1);
    await addBookmark('other', 1);
    await deleteBook('gone');
    expect((await db.bookmarks.toArray()).map((b) => b.bookId)).toEqual(['other']);
  });
});

describe('recordReading', () => {
  it('aggregates per day and adds to the book total', async () => {
    await db.books.add(makeBook({ id: 'r', readingTimeMs: 1000 }));
    const day = new Date(2026, 5, 10, 12).getTime();
    await recordReading('r', 60_000, 3, day);
    await recordReading('r', 30_000, 2, day);
    await recordReading('r', 10_000, 1, day + 86_400_000);
    expect(await db.readingDays.get(['r', '2026-06-10'])).toMatchObject({ ms: 90_000, pages: 5 });
    expect(await db.readingDays.count()).toBe(2);
    expect((await db.books.get('r'))?.readingTimeMs).toBe(101_000);
  });
});
