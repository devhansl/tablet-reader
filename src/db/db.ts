import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Book, BookCover, BookFile, Bookmark, Collection, PageBox, ReadingDay } from './types';

/**
 * Books, PDF files and covers live in separate tables so that listing the
 * library never loads PDF blobs into memory.
 */
export class ReaderDatabase extends Dexie {
  books!: EntityTable<Book, 'id'>;
  files!: EntityTable<BookFile, 'bookId'>;
  covers!: EntityTable<BookCover, 'bookId'>;
  bookmarks!: EntityTable<Bookmark, 'id'>;
  collections!: EntityTable<Collection, 'id'>;
  readingDays!: Table<ReadingDay, [string, string]>;
  pageBoxes!: Table<PageBox, [string, number]>;

  constructor(name = 'folio') {
    super(name);
    this.version(1).stores({
      books: 'id, title, author, addedAt, lastOpenedAt, progress, &hash',
      files: 'bookId',
      covers: 'bookId',
    });
    this.version(2)
      .stores({
        books: 'id, title, author, addedAt, lastOpenedAt, progress, &hash, *collectionIds',
        bookmarks: 'id, bookId, [bookId+page], createdAt',
        collections: 'id, name',
        readingDays: '[bookId+day], bookId, day',
      })
      .upgrade((tx) =>
        tx
          .table('books')
          .toCollection()
          .modify((book: Partial<Book>) => {
            book.favorite ??= false;
            book.collectionIds ??= [];
            book.readingTimeMs ??= 0;
          }),
      );
    // v3: cache of the detected page content (margin detection), recomputable.
    this.version(3).stores({ pageBoxes: '[bookId+page], bookId' });
  }
}

export const db = new ReaderDatabase();
