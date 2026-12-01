import type { Book } from '../db/types';

let counter = 0;

export function makeBook(overrides: Partial<Book> = {}): Book {
  counter++;
  return {
    id: `book-${counter}`,
    title: `Buch ${counter}`,
    author: '',
    fileName: `buch-${counter}.pdf`,
    fileSize: 1000,
    hash: `hash-${counter}`,
    pageCount: 100,
    pageAspect: 0.7,
    addedAt: 1_700_000_000_000 + counter,
    updatedAt: 1_700_000_000_000 + counter,
    lastOpenedAt: null,
    currentPage: 1,
    progress: 0,
    coverVersion: 1,
    favorite: false,
    collectionIds: [],
    readingTimeMs: 0,
    ...overrides,
  };
}

/** Minimal bytes that pass the %PDF header check. */
export function pdfFile(name: string, content = 'content'): File {
  return new File([`%PDF-1.7\n${content}`], name, { type: 'application/pdf' });
}
