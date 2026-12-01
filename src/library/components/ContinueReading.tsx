import { Link } from 'react-router-dom';
import { BookOpen } from 'lucide-react';
import type { Book } from '../../db/types';
import { formatPercent } from '../format';
import { readingStatus } from '../query';
import { BookCover } from './BookCover';

/** The most recently read book that is not finished yet, or null. */
export function lastUnfinished(books: readonly Book[]): Book | null {
  return (
    books
      .filter((b) => readingStatus(b) === 'reading')
      .sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0))[0] ?? null
  );
}

/** Prominent "continue reading" card at the top of the library. */
export function ContinueReading({ book }: { book: Book }) {
  return (
    <section aria-label="Weiterlesen" className="px-10 pb-6 lg:px-14">
      <Link
        to={`/lesen/${book.id}`}
        className="group flex items-center gap-6 rounded-3xl border border-border bg-surface p-5 transition-colors hover:border-muted"
      >
        <BookCover book={book} className="w-24 shrink-0" showProgress={false} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium tracking-wider text-muted uppercase">Weiterlesen</div>
          <div className="mt-1 truncate font-serif text-2xl font-semibold">{book.title}</div>
          {book.author && <div className="truncate text-muted">{book.author}</div>}
          <div className="mt-4 flex items-center gap-4">
            <div className="h-2 max-w-md flex-1 overflow-hidden rounded-full bg-surface-2">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(book.progress * 100)}%` }} />
            </div>
            <span className="shrink-0 text-sm text-muted tabular-nums">
              Seite {book.currentPage} von {book.pageCount} · {formatPercent(book.progress)}
            </span>
          </div>
        </div>
        <span className="hidden shrink-0 items-center gap-2 rounded-full bg-accent px-5 py-3 text-sm font-medium text-accent-contrast md:inline-flex">
          <BookOpen size={18} aria-hidden="true" />
          Weiterlesen
        </span>
      </Link>
    </section>
  );
}
