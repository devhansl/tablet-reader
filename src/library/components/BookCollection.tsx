import { Link } from 'react-router-dom';
import { MoreHorizontal } from 'lucide-react';
import type { Book } from '../../db/types';
import { IconButton } from '../../components/ui/Button';
import { formatBytes, formatDate, progressLabel } from '../format';
import { BookCover } from './BookCover';

interface CollectionProps {
  books: readonly Book[];
  onEdit: (book: Book) => void;
}

export function readerPath(book: Book): string {
  return `/lesen/${book.id}`;
}

export function BookGrid({ books, onEdit }: CollectionProps) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] items-end gap-x-8 gap-y-10 px-10 pb-16 lg:px-14">
      {books.map((book) => (
        <li key={book.id} className="group relative">
          <Link to={readerPath(book)} className="block rounded-md" aria-label={`${book.title} öffnen`}>
            <BookCover book={book} className="w-full transition-transform duration-200 group-active:scale-[0.98]" />
          </Link>
          <div className="mt-3 flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <div className="line-clamp-2 text-sm leading-snug font-medium">{book.title}</div>
              <div className="mt-0.5 truncate text-xs text-muted">{book.author || progressLabel(book)}</div>
              {book.author && <div className="truncate text-xs text-muted">{progressLabel(book)}</div>}
            </div>
            <IconButton
              icon={MoreHorizontal}
              label={`${book.title} bearbeiten`}
              className="-mt-2 -mr-2 text-muted"
              onClick={() => onEdit(book)}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function BookList({ books, onEdit }: CollectionProps) {
  return (
    <ul className="mx-10 mb-16 divide-y divide-border rounded-2xl border border-border bg-surface lg:mx-14">
      {books.map((book) => (
        <li key={book.id} className="flex items-center gap-5 py-3 pr-3 pl-4">
          <Link to={readerPath(book)} className="flex min-w-0 flex-1 items-center gap-5" aria-label={`${book.title} öffnen`}>
            <BookCover book={book} className="w-12 shrink-0" showProgress={false} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{book.title}</div>
              <div className="truncate text-sm text-muted">{book.author || 'Unbekannter Autor'}</div>
            </div>
            <div className="hidden w-40 shrink-0 md:block">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full bg-accent" style={{ width: `${Math.round(book.progress * 100)}%` }} />
              </div>
              <div className="mt-1.5 truncate text-xs text-muted">{progressLabel(book)}</div>
            </div>
            <div className="hidden w-28 shrink-0 text-right text-sm text-muted lg:block">
              <div>{book.pageCount} S.</div>
              <div className="text-xs">{formatBytes(book.fileSize)}</div>
            </div>
            <div className="hidden w-28 shrink-0 text-right text-sm text-muted xl:block">{formatDate(book.addedAt)}</div>
          </Link>
          <IconButton icon={MoreHorizontal} label={`${book.title} bearbeiten`} className="text-muted" onClick={() => onEdit(book)} />
        </li>
      ))}
    </ul>
  );
}
