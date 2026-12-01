import { describe, expect, it } from 'vitest';
import { db } from '../db/db';
import { makeBook } from '../test/fixtures';
import { BACKUP_MAGIC, BackupError, readBackup, validateManifest, writeBackup, type BackupSource } from './format';
import { backupFileName, restoreBackup } from './backupService';

const text = (blob: Blob) => blob.text();

function source(overrides: Partial<BackupSource> = {}): BackupSource {
  const book = makeBook({ id: 'b1', title: 'Erstes Buch', hash: 'h1', favorite: true, collectionIds: ['c1'], readingTimeMs: 5000 });
  const book2 = makeBook({ id: 'b2', title: 'Zweites Buch', hash: 'h2' });
  return {
    createdAt: 1_750_000_000_000,
    books: [
      { book, file: new Blob(['%PDF-eins']), cover: { blob: new Blob(['cover-1']), custom: true } },
      { book: book2, file: new Blob(['%PDF-zwei-länger']), cover: null },
    ],
    collections: [{ id: 'c1', name: 'Romane', createdAt: 1 }],
    bookmarks: [
      { id: 'm1', bookId: 'b1', page: 3, title: 'Anfang', note: 'Notiz', createdAt: 1, updatedAt: 1 },
      { id: 'm2', bookId: 'b2', page: 9, title: 'Seite 9', note: '', createdAt: 1, updatedAt: 1 },
    ],
    readingDays: [{ bookId: 'b1', day: '2026-11-30', ms: 60_000, pages: 4 }],
    settings: { 'folio.theme': 'paper' },
    ...overrides,
  };
}

describe('backup format', () => {
  it('round-trips manifest and blob contents', async () => {
    const file = writeBackup(source());
    expect(await text(file.slice(0, 8))).toBe(BACKUP_MAGIC);

    const parsed = await readBackup(file);
    expect(parsed.manifest.books.map((b) => b.book.title)).toEqual(['Erstes Buch', 'Zweites Buch']);
    expect(await text(parsed.blob(parsed.manifest.books[0]!.file))).toBe('%PDF-eins');
    expect(await text(parsed.blob(parsed.manifest.books[0]!.cover!))).toBe('cover-1');
    expect(await text(parsed.blob(parsed.manifest.books[1]!.file))).toBe('%PDF-zwei-länger');
    expect(parsed.manifest.books[1]!.cover).toBeNull();
    expect(parsed.manifest.settings).toEqual({ 'folio.theme': 'paper' });
    expect(parsed.size).toBe(file.size);
  });

  it('rejects files that are not backups', async () => {
    await expect(readBackup(new Blob(['%PDF-1.7 something long enough']))).rejects.toThrow('keine Read-Me-Hard-Sicherung');
    await expect(readBackup(new Blob(['x']))).rejects.toThrow(BackupError);
  });

  it('rejects truncated backups', async () => {
    const file = writeBackup(source());
    await expect(readBackup(file.slice(0, file.size - 5))).rejects.toThrow('unvollständig');
    await expect(readBackup(file.slice(0, 40))).rejects.toThrow('unvollständig');
  });

  it('validates manifests structurally', () => {
    expect(() => validateManifest({ format: 'other' }, 0)).toThrow('keine Read-Me-Hard-Sicherung');
    expect(() => validateManifest({ format: 'folio-backup', version: 99, books: [], collections: [], bookmarks: [], readingDays: [] }, 0)).toThrow(
      'neueren App-Version',
    );
    expect(() => validateManifest({ format: 'folio-backup', version: 1, books: {}, collections: [], bookmarks: [], readingDays: [] }, 0)).toThrow('beschädigt');
    const bad = { format: 'folio-backup', version: 1, books: [{ book: { id: 'x', title: 'X' }, file: { offset: 0, size: 10, type: '' }, cover: null }], collections: [], bookmarks: [], readingDays: [] };
    expect(() => validateManifest(bad, 5)).toThrow('unvollständig');
    expect(validateManifest(bad, 10).settings).toEqual({});
  });

  it('names backup files by date', () => {
    expect(backupFileName(new Date(2026, 0, 7))).toBe('read-me-hard-sicherung-2026-01-07.folio');
  });
});

describe('restoreBackup', () => {
  it('replace: clears the library and restores everything including preferences', async () => {
    await db.books.add(makeBook({ id: 'old', hash: 'old-hash' }));
    await db.bookmarks.add({ id: 'old-mark', bookId: 'old', page: 1, title: 'x', note: '', createdAt: 1, updatedAt: 1 });
    localStorage.setItem('folio.theme', 'dark');

    const parsed = await readBackup(writeBackup(source()));
    const progress: number[] = [];
    const result = await restoreBackup(parsed, 'replace', (done) => progress.push(done));

    expect(result).toEqual({ booksAdded: 2, booksSkipped: 0, bookmarks: 2, collections: 1 });
    expect((await db.books.toArray()).map((b) => b.id).sort()).toEqual(['b1', 'b2']);
    expect(await db.books.get('b1')).toMatchObject({ favorite: true, collectionIds: ['c1'], readingTimeMs: 5000 });
    expect(await db.files.count()).toBe(2);
    expect(await db.covers.get('b1')).toMatchObject({ custom: true });
    expect(await db.covers.get('b2')).toBeUndefined();
    expect((await db.bookmarks.toArray()).map((b) => b.id).sort()).toEqual(['m1', 'm2']);
    expect(await db.readingDays.get(['b1', '2026-11-30'])).toMatchObject({ ms: 60_000 });
    expect(localStorage.getItem('folio.theme')).toBe('paper');
    expect(progress.at(-1)).toBe(2);
  });

  it('merge: keeps existing data, skips duplicates by id or content and adds the rest', async () => {
    // Same content as b1 under a different id -> skipped.
    await db.books.add(makeBook({ id: 'mine', hash: 'h1', title: 'Meins' }));
    await db.readingDays.add({ bookId: 'b1', day: '2026-11-30', ms: 120_000, pages: 2 });
    localStorage.setItem('folio.theme', 'dark');

    const parsed = await readBackup(writeBackup(source()));
    const result = await restoreBackup(parsed, 'merge');

    expect(result).toMatchObject({ booksAdded: 1, booksSkipped: 1, collections: 1 });
    expect((await db.books.toArray()).map((b) => b.id).sort()).toEqual(['b2', 'mine']);
    // Bookmark of the skipped book has no target book and is not added.
    expect((await db.bookmarks.toArray()).map((b) => b.id)).toEqual(['m2']);
    expect(await db.readingDays.get(['b1', '2026-11-30'])).toMatchObject({ ms: 120_000, pages: 4 });
    expect(localStorage.getItem('folio.theme')).toBe('dark');

    // Restoring the same backup again changes nothing.
    expect(await restoreBackup(parsed, 'merge')).toMatchObject({ booksAdded: 0, booksSkipped: 2, bookmarks: 0, collections: 0 });
  });

  it('fills in fields missing in older backups', async () => {
    const legacy = source();
    const { favorite: _f, collectionIds: _c, readingTimeMs: _r, ...oldBook } = legacy.books[1]!.book;
    legacy.books = [{ ...legacy.books[1]!, book: oldBook as typeof legacy.books[number]['book'] }];
    await restoreBackup(await readBackup(writeBackup(legacy)), 'replace');
    expect(await db.books.get('b2')).toMatchObject({ favorite: false, collectionIds: [], readingTimeMs: 0 });
  });
});
