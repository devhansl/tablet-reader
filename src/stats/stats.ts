import type { Book, ReadingDay } from '../db/types';

const DAY_MS = 86_400_000;

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date: Date | number): string {
  const d = new Date(date);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

function shiftDay(key: string, delta: number): string {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return dayKey(new Date(y, m - 1, d + delta));
}

export interface DailyPoint {
  day: string;
  ms: number;
  pages: number;
}

/** One point per day for the last `count` days (oldest first), gaps filled with 0. */
export function dailySeries(days: readonly ReadingDay[], count: number, today = Date.now()): DailyPoint[] {
  const byDay = new Map<string, DailyPoint>();
  for (const d of days) {
    const point = byDay.get(d.day) ?? { day: d.day, ms: 0, pages: 0 };
    point.ms += d.ms;
    point.pages += d.pages;
    byDay.set(d.day, point);
  }
  const end = dayKey(today);
  return Array.from({ length: count }, (_, i) => {
    const key = shiftDay(end, i - count + 1);
    return byDay.get(key) ?? { day: key, ms: 0, pages: 0 };
  });
}

/** Consecutive days with reading activity, ending today (or yesterday). */
export function readingStreak(days: readonly ReadingDay[], today = Date.now()): number {
  const active = new Set(days.filter((d) => d.ms >= 60_000).map((d) => d.day));
  let key = dayKey(today);
  if (!active.has(key)) key = shiftDay(key, -1);
  let streak = 0;
  while (active.has(key)) {
    streak++;
    key = shiftDay(key, -1);
  }
  return streak;
}

export interface LibraryStats {
  totalMs: number;
  last7DaysMs: number;
  totalPages: number;
  finishedBooks: number;
  startedBooks: number;
  streak: number;
}

export function libraryStats(books: readonly Book[], days: readonly ReadingDay[], today = Date.now()): LibraryStats {
  const weekStart = dayKey(today - 6 * DAY_MS);
  return {
    totalMs: days.reduce((sum, d) => sum + d.ms, 0),
    last7DaysMs: days.filter((d) => d.day >= weekStart).reduce((sum, d) => sum + d.ms, 0),
    totalPages: days.reduce((sum, d) => sum + d.pages, 0),
    finishedBooks: books.filter((b) => b.progress >= 1).length,
    startedBooks: books.filter((b) => b.lastOpenedAt !== null && b.progress < 1).length,
    streak: readingStreak(days, today),
  };
}

export interface BookStats {
  remainingPages: number;
  /** Estimated remaining reading time; null until enough data exists. */
  remainingMs: number | null;
  pagesRead: number;
}

/** Pages left and remaining time, extrapolated from this book's own reading pace. */
export function bookStats(book: Book, days: readonly ReadingDay[]): BookStats {
  const lastPage = Math.round(book.progress * book.pageCount);
  const remainingPages = Math.max(0, book.pageCount - lastPage);
  const pagesRead = days.filter((d) => d.bookId === book.id).reduce((sum, d) => sum + d.pages, 0);
  const msPerPage = pagesRead >= 5 && book.readingTimeMs > 0 ? book.readingTimeMs / pagesRead : null;
  return { remainingPages, pagesRead, remainingMs: msPerPage === null ? null : remainingPages * msPerPage };
}

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return ms > 0 ? '< 1 Min.' : '0 Min.';
  if (minutes < 60) return `${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} Std. ${rest} Min.` : `${hours} Std.`;
}

const UNIT_MS = { min: 60_000, h: 3_600_000, d: 86_400_000, y: 365.25 * 86_400_000 } as const;
const UNIT_LABEL = {
  min: ['Minute', 'Minuten'],
  h: ['Stunde', 'Stunden'],
  d: ['Tag', 'Tage'],
  y: ['Jahr', 'Jahre'],
} as const;

/** Reading time in a fixed unit, with as many decimals as small values need. */
export function formatInUnit(ms: number, unit: keyof typeof UNIT_MS): string {
  const value = ms / UNIT_MS[unit];
  const [one, many] = UNIT_LABEL[unit];
  if (value === 0) return `0 ${many}`;
  if (value < 0.01) return `< 0,01 ${many}`;
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  const rounded = Number(value.toFixed(digits));
  const text = rounded.toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: digits });
  return `${text} ${rounded === 1 ? one : many}`;
}

/** Reading time of the given calendar day across all books. */
export function msOnDay(days: readonly ReadingDay[], key: string): number {
  return days.filter((d) => d.day === key).reduce((sum, d) => sum + d.ms, 0);
}

/** Consecutive days (ending today or yesterday) on which the daily goal was reached. */
export function goalStreak(days: readonly ReadingDay[], goalMs: number, today = Date.now()): number {
  if (goalMs <= 0) return 0;
  const totals = new Map<string, number>();
  for (const d of days) totals.set(d.day, (totals.get(d.day) ?? 0) + d.ms);
  const reached = (key: string) => (totals.get(key) ?? 0) >= goalMs;
  let key = dayKey(today);
  if (!reached(key)) key = shiftDay(key, -1);
  let streak = 0;
  while (reached(key)) {
    streak++;
    key = shiftDay(key, -1);
  }
  return streak;
}
