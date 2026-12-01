import type { Book } from '../db/types';

export type ReadingStatus = 'unread' | 'reading' | 'finished';
export type StatusFilter = 'all' | ReadingStatus;
export type SortKey = 'title' | 'author' | 'addedAt' | 'lastOpenedAt' | 'progress';
export type SortDirection = 'asc' | 'desc';

/** 'all', 'favorites' or a collection id. */
export type Shelf = string;
export const SHELF_ALL = 'all';
export const SHELF_FAVORITES = 'favorites';

export interface LibraryQuery {
  search: string;
  shelf?: Shelf;
  status: StatusFilter;
  sort: SortKey;
  direction: SortDirection;
}

export const SORT_LABELS: Record<SortKey, string> = {
  title: 'Titel',
  author: 'Autor',
  addedAt: 'Hinzugefügt',
  lastOpenedAt: 'Zuletzt gelesen',
  progress: 'Fortschritt',
};

export const STATUS_LABELS: Record<StatusFilter, string> = {
  all: 'Alle',
  unread: 'Ungelesen',
  reading: 'Am Lesen',
  finished: 'Gelesen',
};

export function readingStatus(book: Pick<Book, 'lastOpenedAt' | 'progress'>): ReadingStatus {
  if (book.progress >= 1) return 'finished';
  if (book.lastOpenedAt === null) return 'unread';
  return 'reading';
}

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

function normalize(value: string): string {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function compare(a: Book, b: Book, key: SortKey): number {
  switch (key) {
    case 'title':
      return collator.compare(a.title, b.title);
    case 'author':
      // Books without author go last, regardless of direction handled by caller.
      return collator.compare(a.author, b.author);
    case 'addedAt':
      return a.addedAt - b.addedAt;
    case 'lastOpenedAt':
      return (a.lastOpenedAt ?? 0) - (b.lastOpenedAt ?? 0);
    case 'progress':
      return a.progress - b.progress;
  }
}

export function inShelf(book: Pick<Book, 'favorite' | 'collectionIds'>, shelf: Shelf): boolean {
  if (shelf === SHELF_ALL) return true;
  if (shelf === SHELF_FAVORITES) return book.favorite;
  return book.collectionIds.includes(shelf);
}

export function applyLibraryQuery(books: readonly Book[], query: LibraryQuery): Book[] {
  const terms = normalize(query.search).split(/\s+/).filter(Boolean);
  const factor = query.direction === 'asc' ? 1 : -1;

  return books
    .filter((book) => inShelf(book, query.shelf ?? SHELF_ALL))
    .filter((book) => query.status === 'all' || readingStatus(book) === query.status)
    .filter((book) => {
      if (terms.length === 0) return true;
      const haystack = normalize(`${book.title} ${book.author} ${book.fileName}`);
      return terms.every((term) => haystack.includes(term));
    })
    .sort((a, b) => {
      if (query.sort === 'author' && !a.author !== !b.author) return a.author ? -1 : 1;
      return factor * compare(a, b, query.sort) || collator.compare(a.title, b.title);
    });
}
