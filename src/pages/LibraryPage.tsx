import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCachedLiveQuery } from '../db/useCachedQuery';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, FilePlus2, LayoutGrid, Library, List, Search, SearchX, X } from 'lucide-react';
import { db } from '../db/db';
import { PageHeader } from '../components/layout/PageHeader';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingState } from '../components/ui/LoadingState';
import { Button, IconButton } from '../components/ui/Button';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { applyLibraryQuery, SHELF_ALL, SHELF_FAVORITES, SORT_LABELS, STATUS_LABELS, type SortKey, type StatusFilter } from '../library/query';
import { ShelfBar } from '../library/components/ShelfBar';
import { ContinueReading, lastUnfinished } from '../library/components/ContinueReading';
import { ManageCollectionsDialog } from '../library/components/ManageCollectionsDialog';
import { useLibraryPrefs, type LibraryView } from '../library/useLibraryPrefs';
import { useImport } from '../library/useImport';
import { BookGrid, BookList } from '../library/components/BookCollection';
import { EditBookDialog } from '../library/components/EditBookDialog';
import { ImportStatus } from '../library/components/ImportStatus';
import { takeSharedFiles } from '../library/sharedFiles';
import { BackupReminder } from '../backup/backupReminder';

const STATUS_OPTIONS = (Object.keys(STATUS_LABELS) as StatusFilter[]).map((value) => ({ value, label: STATUS_LABELS[value] }));
const VIEW_OPTIONS = [
  { value: 'grid' as LibraryView, label: 'Rasteransicht', icon: LayoutGrid },
  { value: 'list' as LibraryView, label: 'Listenansicht', icon: List },
];

export function LibraryPage() {
  const books = useCachedLiveQuery('books', () => db.books.toArray());
  const collections = useCachedLiveQuery('collections', () => db.collections.toArray());
  const [manageOpen, setManageOpen] = useState(false);
  const [prefs, setPrefs] = useLibraryPrefs();
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const importer = useImport();
  const runImport = importer.run;

  // PDFs shared to Liesl from another app (Android "Teilen") are imported right away.
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const shared = params.has('geteilt');
  useEffect(() => {
    let active = true;
    void takeSharedFiles().then((files) => {
      if (active && files.length > 0) void runImport(files);
    });
    if (shared) void navigate('/', { replace: true });
    return () => {
      active = false;
    };
  }, [shared, navigate, runImport]);

  // A deleted collection falls back to all books.
  const shelf =
    prefs.shelf === SHELF_ALL || prefs.shelf === SHELF_FAVORITES || !collections || collections.some((c) => c.id === prefs.shelf)
      ? prefs.shelf
      : SHELF_ALL;
  const visible = useMemo(
    () => applyLibraryQuery(books ?? [], { search, shelf, status: prefs.status, sort: prefs.sort, direction: prefs.direction }),
    [books, search, shelf, prefs.status, prefs.sort, prefs.direction],
  );
  const editing = editingId ? books?.find((b) => b.id === editingId) : undefined;
  // Shown only on the unfiltered library, so it never hides search results.
  const continueBook = books && !search && shelf === SHELF_ALL && prefs.status === 'all' ? lastUnfinished(books) : null;

  const startImport = (files: FileList | null) => {
    if (files && files.length > 0 && !importer.state.running) void importer.run(Array.from(files));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    startImport(e.dataTransfer.files);
  };

  const importButton = (
    <>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        data-testid="pdf-input"
        onChange={(e) => {
          startImport(e.target.files);
          e.target.value = '';
        }}
      />
      <Button variant="primary" icon={FilePlus2} onClick={() => fileInput.current?.click()} disabled={importer.state.running}>
        PDF importieren
      </Button>
    </>
  );

  const total = books?.length ?? 0;

  return (
    <div
      className="relative min-h-full"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      <PageHeader
        title="Bibliothek"
        subtitle={total === 0 ? 'Deine lokal gespeicherten Bücher' : total === 1 ? '1 Buch' : `${total} Bücher`}
        actions={importButton}
      />

      {books && <BackupReminder books={books} />}
      {continueBook && <ContinueReading book={continueBook} />}

      {books && total > 0 && (
        <ShelfBar
          books={books}
          collections={collections ?? []}
          shelf={shelf}
          onChange={(s) => setPrefs({ shelf: s })}
          onManage={() => setManageOpen(true)}
        />
      )}

      {books && total > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 bg-bg/90 px-10 py-3 backdrop-blur lg:px-14">
          <div className="relative min-w-60 flex-1">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              placeholder="Titel oder Autor suchen"
              aria-label="Bibliothek durchsuchen"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11 w-full rounded-full border border-border bg-surface pr-11 pl-11 outline-none focus:border-accent [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <IconButton icon={X} label="Suche leeren" className="absolute top-0 right-0 text-muted" onClick={() => setSearch('')} />
            )}
          </div>
          <SegmentedControl label="Lesestatus" value={prefs.status} options={STATUS_OPTIONS} onChange={(status) => setPrefs({ status })} />
          <div className="flex items-center rounded-full bg-surface-2 p-1">
            <select
              aria-label="Sortieren nach"
              value={prefs.sort}
              onChange={(e) => setPrefs({ sort: e.target.value as SortKey })}
              className="h-9 cursor-pointer rounded-full bg-transparent pr-2 pl-4 text-sm font-medium outline-none"
            >
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
            <IconButton
              icon={prefs.direction === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow}
              label={prefs.direction === 'asc' ? 'Aufsteigend sortiert' : 'Absteigend sortiert'}
              className="h-9 w-9"
              onClick={() => setPrefs({ direction: prefs.direction === 'asc' ? 'desc' : 'asc' })}
            />
          </div>
          <SegmentedControl label="Ansicht" value={prefs.view} options={VIEW_OPTIONS} onChange={(view) => setPrefs({ view })} iconOnly />
        </div>
      )}

      {!books && <LoadingState label="Bibliothek wird geladen …" />}

      {books && total === 0 && (
        <EmptyState icon={Library} title="Noch keine Bücher">
          Tippe auf „PDF importieren“ oder ziehe PDF-Dateien hierher. Alle Dateien bleiben ausschließlich auf diesem Gerät.
        </EmptyState>
      )}

      {books && total > 0 && visible.length === 0 && (
        <EmptyState icon={SearchX} title="Keine Treffer">
          {shelf === SHELF_FAVORITES && !search && prefs.status === 'all'
            ? 'Markiere Bücher über „Buch bearbeiten“ als Favorit.'
            : shelf !== SHELF_ALL && !search && prefs.status === 'all'
              ? 'Diese Sammlung ist leer. Ordne Bücher über „Buch bearbeiten“ zu.'
              : 'Kein Buch passt zur aktuellen Suche oder zum Filter.'}
        </EmptyState>
      )}

      {visible.length > 0 && (
        <div className="pt-4">
          {prefs.view === 'grid' ? (
            <BookGrid books={visible} onEdit={(b) => setEditingId(b.id)} />
          ) : (
            <BookList books={visible} onEdit={(b) => setEditingId(b.id)} />
          )}
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-30 m-4 flex items-center justify-center rounded-3xl border-2 border-dashed border-accent bg-bg/80">
          <span className="font-serif text-2xl">PDF-Dateien hier ablegen</span>
        </div>
      )}

      {editing && <EditBookDialog key={editing.id} book={editing} collections={collections ?? []} onClose={() => setEditingId(null)} />}
      {manageOpen && <ManageCollectionsDialog collections={collections ?? []} books={books ?? []} onClose={() => setManageOpen(false)} />}
      <ImportStatus state={importer.state} onDismiss={importer.dismiss} />
    </div>
  );
}
