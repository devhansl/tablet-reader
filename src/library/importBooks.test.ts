import { describe, expect, it, vi } from 'vitest';
import { db } from '../db/db';
import { pdfFile } from '../test/fixtures';
import { importPdfs, titleFromFileName, type PdfExtractor } from './importBooks';
import { deleteBook, saveReadingPosition, setCover, updateBookMeta } from './bookRepository';

const extractor: PdfExtractor = async () => ({
  title: '',
  author: 'Autorin',
  pageCount: 42,
  pageAspect: 0.7,
  cover: new Blob(['cover'], { type: 'image/jpeg' }),
});

describe('importPdfs', () => {
  it('stores book, file and cover persistently', async () => {
    const [result] = await importPdfs([pdfFile('Mein_Buch.pdf')], extractor);
    expect(result?.status).toBe('imported');

    const books = await db.books.toArray();
    expect(books).toHaveLength(1);
    const book = books[0]!;
    expect(book).toMatchObject({ title: 'Mein Buch', author: 'Autorin', pageCount: 42, progress: 0, lastOpenedAt: null });
    expect(await db.files.get(book.id)).toBeDefined();
    expect(await db.covers.get(book.id)).toMatchObject({ custom: false });
  });

  it('prefers the PDF title over the file name', async () => {
    await importPdfs([pdfFile('x.pdf')], async (d) => ({ ...(await extractor(d)), title: 'Echter Titel' }));
    expect((await db.books.toArray())[0]?.title).toBe('Echter Titel');
  });

  it('detects duplicates by content', async () => {
    const results = await importPdfs([pdfFile('a.pdf', 'same'), pdfFile('b.pdf', 'same'), pdfFile('c.pdf', 'other')], extractor);
    expect(results.map((r) => r.status)).toEqual(['imported', 'duplicate', 'imported']);
    expect(await db.books.count()).toBe(2);
  });

  it('rejects non-PDF and broken files without storing anything', async () => {
    const failing: PdfExtractor = vi.fn(async () => {
      throw new Error('broken');
    });
    const results = await importPdfs(
      [new File(['hello'], 'notes.txt', { type: 'text/plain' }), new File(['garbage'], 'fake.pdf'), pdfFile('broken.pdf')],
      failing,
    );
    expect(results.map((r) => r.status)).toEqual(['failed', 'failed', 'failed']);
    expect(failing).toHaveBeenCalledTimes(1);
    expect(await db.books.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
  });

  it('reports progress', async () => {
    const progress = vi.fn();
    await importPdfs([pdfFile('a.pdf', '1'), pdfFile('b.pdf', '2')], extractor, progress);
    expect(progress).toHaveBeenLastCalledWith(2, 2, '');
  });
});

describe('bookRepository', () => {
  async function imported() {
    const [r] = await importPdfs([pdfFile('repo.pdf')], extractor);
    if (r?.status !== 'imported') throw new Error('import failed');
    return r.book;
  }

  it('updates metadata and rejects empty titles', async () => {
    const book = await imported();
    await updateBookMeta(book.id, { title: '  Neu  ', author: ' A ' });
    expect(await db.books.get(book.id)).toMatchObject({ title: 'Neu', author: 'A' });
    await expect(updateBookMeta(book.id, { title: ' ', author: '' })).rejects.toThrow();
  });

  it('replaces the cover and bumps its version', async () => {
    const book = await imported();
    await setCover(book.id, new Blob(['x']), true);
    expect((await db.books.get(book.id))?.coverVersion).toBe(2);
    expect((await db.covers.get(book.id))?.custom).toBe(true);
  });

  it('saves reading position and progress', async () => {
    const book = await imported();
    await saveReadingPosition(book.id, 20, 21, 42);
    expect(await db.books.get(book.id)).toMatchObject({ currentPage: 20, progress: 0.5 });
    expect((await db.books.get(book.id))?.lastOpenedAt).toBeTypeOf('number');
  });

  it('deletes book, file and cover together', async () => {
    const book = await imported();
    await deleteBook(book.id);
    expect(await db.books.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
    expect(await db.covers.count()).toBe(0);
  });
});

describe('titleFromFileName', () => {
  it('cleans file names', () => {
    expect(titleFromFileName('Der_Prozess  .PDF')).toBe('Der Prozess');
    expect(titleFromFileName('.pdf')).toBe('Unbenannt');
  });
});
