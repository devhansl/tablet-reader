import { beforeEach, describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { db, ReaderDatabase } from '../db/db';
import { makeBook } from '../test/fixtures';
import { takeOverLibrary, takeOverPreferences } from './takeOver';

const PREVIOUS = 'folio';

beforeEach(async () => {
  localStorage.clear();
  await Promise.all(db.tables.map((t) => t.clear()));
  await Dexie.delete(PREVIOUS);
});

describe('take-over of an existing library', () => {
  it('moves books, PDFs, covers, bookmarks and statistics, then deletes the old storage', async () => {
    const old = new ReaderDatabase(PREVIOUS);
    await old.open();
    await old.books.bulkAdd([makeBook({ id: 'a', title: 'Alpha' }), makeBook({ id: 'b', title: 'Beta' })]);
    await old.files.bulkAdd([
      { bookId: 'a', blob: new Blob(['%PDF-a']) },
      { bookId: 'b', blob: new Blob(['%PDF-b']) },
    ]);
    await old.bookmarks.add({ id: 'm', bookId: 'a', page: 3, note: 'Notiz', createdAt: 1 } as never);
    await old.readingDays.add({ bookId: 'a', day: '2026-11-30', ms: 60_000, pages: 2 });
    old.close();

    const progress: number[] = [];
    expect(await takeOverLibrary((done) => progress.push(done))).toBe(true);
    expect((await db.books.toArray()).map((b) => b.title).sort()).toEqual(['Alpha', 'Beta']);
    expect((await db.files.toCollection().primaryKeys()).sort()).toEqual(['a', 'b']);
    expect((await db.files.get('b'))?.blob).toBeTruthy();
    expect(await db.bookmarks.count()).toBe(1);
    expect(await db.readingDays.count()).toBe(1);
    expect(progress).toEqual([1, 2]);
    expect(await Dexie.exists(PREVIOUS)).toBe(false);
    // Nothing to do on the next start.
    expect(await takeOverLibrary()).toBe(false);
  });

  it('does nothing on a fresh install', async () => {
    expect(await takeOverLibrary()).toBe(false);
    expect(await db.books.count()).toBe(0);
  });

  it('moves preferences and maps the former standard theme', () => {
    localStorage.setItem(`${PREVIOUS}.theme`, 'hard');
    localStorage.setItem(`${PREVIOUS}.info`, '{"vertical":"top"}');
    localStorage.setItem(`${PREVIOUS}.brand`, '1');
    localStorage.setItem('liesl.stats', '{"unit":"min"}');
    localStorage.setItem(`${PREVIOUS}.stats`, '{"unit":"y"}');
    expect(takeOverPreferences()).toBe(4);
    expect(localStorage.getItem('liesl.theme')).toBe('liesl');
    expect(localStorage.getItem('liesl.info')).toBe('{"vertical":"top"}');
    expect(localStorage.getItem('liesl.stats')).toBe('{"unit":"min"}'); // newer value wins
    expect(localStorage.getItem('liesl.brand')).toBeNull();
    expect(Object.keys(localStorage).filter((k) => k.startsWith(PREVIOUS))).toEqual([]);
  });
});
