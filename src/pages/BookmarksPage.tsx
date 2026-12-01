import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCachedLiveQuery } from '../db/useCachedQuery';
import { BookMarked, Search, SearchX, X } from 'lucide-react';
import { db } from '../db/db';
import type { Book, Bookmark } from '../db/types';
import { PageHeader } from '../components/layout/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingState } from '../components/ui/LoadingState';
import { IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { BookmarkItem } from '../bookmarks/BookmarkItem';
import { sortBookmarks } from '../bookmarks/bookmarkRepository';
import { BookCover } from '../library/components/BookCover';

type Filter = 'all' | 'notes';
const FILTERS = [
  { value: 'all' as Filter, label: 'Alle' },
  { value: 'notes' as Filter, label: 'Mit Notiz' },
];

function normalize(value: string): string {
  return value.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** Library-wide bookmark overview, grouped by book. */
export function BookmarksPage() {
  const bookmarks = useCachedLiveQuery('bookmarks', () => db.bookmarks.toArray());
  const books = useCachedLiveQuery('books', () => db.books.toArray());
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const navigate = useNavigate();

  const groups = useMemo(() => {
    if (!bookmarks || !books) return [];
    const byId = new Map(books.map((b) => [b.id, b]));
    const terms = normalize(search).split(/\s+/).filter(Boolean);
    const result = new Map<string, { book: Book; items: Bookmark[] }>();
    for (const bm of bookmarks) {
      const book = byId.get(bm.bookId);
      if (!book) continue;
      if (filter === 'notes' && !bm.note) continue;
      const haystack = normalize(`${bm.title} ${bm.note} ${book.title} ${book.author}`);
      if (!terms.every((t) => haystack.includes(t))) continue;
      const group = result.get(book.id) ?? { book, items: [] };
      group.items.push(bm);
      result.set(book.id, group);
    }
    return [...result.values()]
      .map((g) => ({ ...g, items: sortBookmarks(g.items) }))
      .sort((a, b) => a.book.title.localeCompare(b.book.title, 'de', { numeric: true }));
  }, [bookmarks, books, search, filter]);

  const total = bookmarks?.filter((b) => books?.some((book) => book.id === b.bookId)).length ?? 0;
  const open = (bm: Bookmark) => navigate(`/lesen/${bm.bookId}?seite=${bm.page}`);

  return (
    <>
      <PageHeader
        title="Lesezeichen"
        subtitle={total === 0 ? 'Alle Lesezeichen deiner Bibliothek' : total === 1 ? '1 Lesezeichen' : `${total} Lesezeichen`}
      />

      {(!bookmarks || !books) && <LoadingState label="Lesezeichen werden geladen …" />}

      {bookmarks && books && total === 0 && (
        <EmptyState icon={BookMarked} title="Keine Lesezeichen">
          Tippe beim Lesen auf das Lesezeichen-Symbol, um eine Seite zu markieren. Namen und Notizen kannst du jederzeit ergänzen.
        </EmptyState>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center gap-3 px-10 pb-6 lg:px-14">
          <div className="relative min-w-60 flex-1">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              placeholder="Lesezeichen, Notizen oder Bücher durchsuchen"
              aria-label="Lesezeichen durchsuchen"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-full border border-border bg-surface pr-11 pl-11 outline-none focus:border-accent [&::-webkit-search-cancel-button]:hidden"
            />
            {search && <IconButton icon={X} label="Suche leeren" className="absolute top-0 right-0 text-muted" onClick={() => setSearch('')} />}
          </div>
          <SegmentedControl label="Lesezeichen filtern" value={filter} options={FILTERS} onChange={setFilter} />
        </div>
      )}

      {total > 0 && groups.length === 0 && (
        <EmptyState icon={SearchX} title="Keine Treffer">
          Kein Lesezeichen passt zur Suche oder zum Filter.
        </EmptyState>
      )}

      <div className="space-y-6 px-10 pb-16 lg:px-14">
        {groups.map(({ book, items }) => (
          <section key={book.id} aria-label={book.title} className="overflow-hidden rounded-2xl border border-border bg-surface">
            <header className="flex items-center gap-4 border-b border-border px-5 py-3.5">
              <BookCover book={book} className="w-9 shrink-0" showProgress={false} />
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-serif text-lg font-semibold">{book.title}</h2>
                {book.author && <div className="truncate text-sm text-muted">{book.author}</div>}
              </div>
              <span className="text-sm text-muted tabular-nums">{items.length}</span>
            </header>
            <ul className="divide-y divide-border">
              {items.map((bm) => (
                <li key={bm.id}>
                  <BookmarkItem bookmark={bm} onOpen={open} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
