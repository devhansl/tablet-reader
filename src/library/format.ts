import type { Book } from '../db/types';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toLocaleString('de-DE', { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[unit]}`;
}

const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short', year: 'numeric' });

export function formatDate(timestamp: number | null): string {
  return timestamp === null ? '–' : dateFormat.format(timestamp);
}

export function formatPercent(progress: number): string {
  return `${Math.round(progress * 100)} %`;
}

export function progressLabel(book: Book): string {
  if (book.progress >= 1) return 'Gelesen';
  if (book.lastOpenedAt === null) return 'Neu';
  return `${formatPercent(book.progress)} · S. ${book.currentPage} von ${book.pageCount}`;
}
