import { describe, expect, it } from 'vitest';
import { makeBook } from '../test/fixtures';
import { bookStats, dailySeries, dayKey, formatDuration, libraryStats, readingStreak } from './stats';

const today = new Date(2026, 11, 1, 15).getTime(); // 1 Dec 2026
const day = (bookId: string, d: string, minutes: number, pages = 0) => ({ bookId, day: d, ms: minutes * 60_000, pages });

describe('dayKey', () => {
  it('uses the local calendar day', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('dailySeries', () => {
  it('fills gaps and sums books per day, oldest first', () => {
    const series = dailySeries([day('a', '2026-12-01', 10, 4), day('b', '2026-12-01', 5, 1), day('a', '2026-11-29', 20)], 4, today);
    expect(series.map((p) => p.day)).toEqual(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
    expect(series.map((p) => p.ms / 60_000)).toEqual([0, 20, 0, 15]);
    expect(series[3]?.pages).toBe(5);
  });

  it('crosses month boundaries', () => {
    expect(dailySeries([], 3, new Date(2026, 2, 1).getTime()).map((p) => p.day)).toEqual(['2026-02-27', '2026-02-28', '2026-03-01']);
  });
});

describe('readingStreak', () => {
  it('counts consecutive days ending today or yesterday', () => {
    expect(readingStreak([day('a', '2026-12-01', 5), day('a', '2026-11-30', 5), day('a', '2026-11-28', 5)], today)).toBe(2);
    expect(readingStreak([day('a', '2026-11-30', 5), day('a', '2026-11-29', 5)], today)).toBe(2);
    expect(readingStreak([day('a', '2026-11-28', 5)], today)).toBe(0);
  });

  it('ignores days with less than a minute', () => {
    expect(readingStreak([{ bookId: 'a', day: '2026-12-01', ms: 20_000, pages: 1 }], today)).toBe(0);
  });
});

describe('libraryStats', () => {
  it('summarises time, pages and books', () => {
    const books = [makeBook({ progress: 1, lastOpenedAt: 1 }), makeBook({ progress: 0.3, lastOpenedAt: 1 }), makeBook()];
    const stats = libraryStats(books, [day('a', '2026-12-01', 30, 10), day('a', '2026-11-20', 60, 20)], today);
    expect(stats).toMatchObject({ totalMs: 90 * 60_000, last7DaysMs: 30 * 60_000, totalPages: 30, finishedBooks: 1, startedBooks: 1, streak: 1 });
  });
});

describe('bookStats', () => {
  it('estimates remaining pages and time from the reading pace', () => {
    const book = makeBook({ id: 'x', pageCount: 200, progress: 0.25, readingTimeMs: 50 * 60_000 });
    const stats = bookStats(book, [day('x', '2026-12-01', 50, 50)]);
    expect(stats.remainingPages).toBe(150);
    expect(stats.remainingMs).toBe(150 * 60_000);
  });

  it('has no time estimate without enough data', () => {
    expect(bookStats(makeBook({ id: 'y', progress: 0.1 }), []).remainingMs).toBeNull();
  });
});

describe('formatDuration', () => {
  it('formats minutes and hours', () => {
    expect(formatDuration(0)).toBe('0 Min.');
    expect(formatDuration(20_000)).toBe('< 1 Min.');
    expect(formatDuration(45 * 60_000)).toBe('45 Min.');
    expect(formatDuration(125 * 60_000)).toBe('2 Std. 5 Min.');
    expect(formatDuration(120 * 60_000)).toBe('2 Std.');
  });
});
