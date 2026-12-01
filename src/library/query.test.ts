import { describe, expect, it } from 'vitest';
import { makeBook } from '../test/fixtures';
import { applyLibraryQuery, readingStatus, type LibraryQuery } from './query';

const base: LibraryQuery = { search: '', status: 'all', sort: 'title', direction: 'asc' };

const books = [
  makeBook({ title: 'Zauberberg', author: 'Thomas Mann', addedAt: 3, lastOpenedAt: 10, progress: 0.5 }),
  makeBook({ title: 'Ästhetik', author: '', addedAt: 1, lastOpenedAt: null, progress: 0 }),
  makeBook({ title: 'Band 10', author: 'Anna Arendt', addedAt: 2, lastOpenedAt: 20, progress: 1 }),
  makeBook({ title: 'Band 2', author: 'Bert Brecht', addedAt: 4, lastOpenedAt: null, progress: 0 }),
];
const titles = (q: Partial<LibraryQuery>) => applyLibraryQuery(books, { ...base, ...q }).map((b) => b.title);

describe('applyLibraryQuery', () => {
  it('sorts titles naturally and locale-aware', () => {
    expect(titles({})).toEqual(['Ästhetik', 'Band 2', 'Band 10', 'Zauberberg']);
    expect(titles({ direction: 'desc' })).toEqual(['Zauberberg', 'Band 10', 'Band 2', 'Ästhetik']);
  });

  it('sorts by author with missing authors last', () => {
    expect(titles({ sort: 'author' })).toEqual(['Band 10', 'Band 2', 'Zauberberg', 'Ästhetik']);
    expect(titles({ sort: 'author', direction: 'desc' })).toEqual(['Zauberberg', 'Band 2', 'Band 10', 'Ästhetik']);
  });

  it('sorts by date, last opened and progress', () => {
    expect(titles({ sort: 'addedAt', direction: 'desc' })).toEqual(['Band 2', 'Zauberberg', 'Band 10', 'Ästhetik']);
    expect(titles({ sort: 'lastOpenedAt', direction: 'desc' }).slice(0, 2)).toEqual(['Band 10', 'Zauberberg']);
    expect(titles({ sort: 'progress', direction: 'desc' })[0]).toBe('Band 10');
  });

  it('searches title and author, ignoring case and diacritics', () => {
    expect(titles({ search: 'asthetik' })).toEqual(['Ästhetik']);
    expect(titles({ search: 'mann zauber' })).toEqual(['Zauberberg']);
    expect(titles({ search: 'band' })).toHaveLength(2);
    expect(titles({ search: 'nichts' })).toEqual([]);
  });

  it('filters by reading status', () => {
    expect(titles({ status: 'unread' })).toEqual(['Ästhetik', 'Band 2']);
    expect(titles({ status: 'reading' })).toEqual(['Zauberberg']);
    expect(titles({ status: 'finished' })).toEqual(['Band 10']);
  });

  it('derives reading status', () => {
    expect(readingStatus({ lastOpenedAt: null, progress: 0 })).toBe('unread');
    expect(readingStatus({ lastOpenedAt: 1, progress: 0.2 })).toBe('reading');
    expect(readingStatus({ lastOpenedAt: 1, progress: 1 })).toBe('finished');
  });
});
