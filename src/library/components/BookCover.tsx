import { CheckCircle2, Heart } from 'lucide-react';
import type { Book } from '../../db/types';
import { readingStatus } from '../query';
import { useCoverUrl } from '../useCoverUrl';

interface BookCoverProps {
  book: Book;
  className?: string;
  showProgress?: boolean;
}

export function BookCover({ book, className = '', showProgress = true }: BookCoverProps) {
  const url = useCoverUrl(book.id, book.coverVersion);
  const status = readingStatus(book);

  return (
    <div
      className={`relative overflow-hidden rounded-md bg-surface-2 shadow-soft ${className}`}
      style={{ aspectRatio: `${Math.min(Math.max(book.pageAspect, 0.5), 1.5)}` }}
    >
      {url ? (
        <img src={url} alt="" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center p-3 text-center font-serif text-sm text-muted">
          {book.title}
        </div>
      )}
      {/* Spine highlight for a subtle physical feel */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/20 to-transparent" />
      {showProgress && status === 'reading' && (
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-black/30" aria-hidden="true">
          <div className="h-full bg-accent" style={{ width: `${Math.round(book.progress * 100)}%` }} />
        </div>
      )}
      {showProgress && book.favorite && (
        <span className="absolute top-2 left-3 rounded-full bg-black/55 p-1 text-white">
          <Heart size={14} className="fill-current" aria-label="Favorit" />
        </span>
      )}
      {showProgress && status === 'finished' && (
        <span className="absolute top-2 right-2 rounded-full bg-black/55 p-1 text-white">
          <CheckCircle2 size={16} aria-label="Gelesen" />
        </span>
      )}
    </div>
  );
}
