import { useRef, useState, type FormEvent } from 'react';
import { FileImage, FileText, Heart, Plus, Trash2 } from 'lucide-react';
import type { Book, Collection } from '../../db/types';
import { createCollection, setBookCollections, setFavorite } from '../collections';
import { formatDuration } from '../../stats/stats';
import { Modal } from '../../components/ui/Modal';
import { Button, IconButton } from '../../components/ui/Button';
import { deleteBook, getBookFile, setCover, updateBookMeta } from '../bookRepository';
import { formatBytes, formatDate } from '../format';
import { BookCover } from './BookCover';

interface EditBookDialogProps {
  book: Book;
  collections: readonly Collection[];
  onClose: () => void;
}

const inputClass =
  'h-12 w-full rounded-xl border border-border bg-bg px-4 text-base outline-none transition-colors focus:border-accent';

export function EditBookDialog({ book, collections, onClose }: EditBookDialogProps) {
  const [newCollection, setNewCollection] = useState('');
  const [title, setTitle] = useState(book.title);
  const [author, setAuthor] = useState(book.author);
  const [coverPageInput, setCoverPageInput] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);

  async function guarded(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unbekannter Fehler');
    } finally {
      setBusy(false);
    }
  }

  const addToNewCollection = () => {
    const name = newCollection;
    void guarded(async () => {
      const created = await createCollection(name);
      await setBookCollections(book.id, [...book.collectionIds, created.id]);
      setNewCollection('');
    });
  };

  const save = (e: FormEvent) => {
    e.preventDefault();
    void guarded(async () => {
      await updateBookMeta(book.id, { title, author });
      onClose();
    });
  };

  const coverFromImage = (file: File | undefined) => {
    if (!file) return;
    void guarded(async () => {
      const { imageToCover } = await import('../../pdf/extract');
      await setCover(book.id, await imageToCover(file), true);
    });
  };

  const coverFromPage = () =>
    guarded(async () => {
      const coverPage = Math.min(book.pageCount, Math.max(1, Number.parseInt(coverPageInput, 10) || 1));
      setCoverPageInput(String(coverPage));
      const blob = await getBookFile(book.id);
      if (!blob) throw new Error('PDF-Datei nicht gefunden.');
      const { renderCoverFromPage } = await import('../../pdf/extract');
      await setCover(book.id, await renderCoverFromPage(blob, coverPage), coverPage !== 1);
    });

  const remove = () =>
    guarded(async () => {
      await deleteBook(book.id);
      onClose();
    });

  return (
    <Modal
      title="Buch bearbeiten"
      onClose={onClose}
      footer={
        confirmDelete ? (
          <>
            <span className="mr-auto text-sm">„{book.title}“ endgültig löschen?</span>
            <Button variant="ghost" onClick={() => setConfirmDelete(false)} disabled={busy}>
              Abbrechen
            </Button>
            <Button variant="danger" icon={Trash2} onClick={() => void remove()} disabled={busy}>
              Löschen
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" icon={Trash2} className="mr-auto" onClick={() => setConfirmDelete(true)} disabled={busy}>
              Buch löschen
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="primary" type="submit" form="edit-book-form" disabled={busy || !title.trim()}>
              Speichern
            </Button>
          </>
        )
      }
    >
      <div className="flex gap-8">
        <div className="w-40 shrink-0">
          <BookCover book={book} showProgress={false} className="w-full" />
          <div className="mt-4 space-y-2">
            <input
              ref={imageInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                coverFromImage(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <Button icon={FileImage} className="w-full" onClick={() => imageInput.current?.click()} disabled={busy}>
              Bild wählen
            </Button>
            <Button
              icon={Heart}
              className={`w-full ${book.favorite ? '[&_svg]:fill-current text-red-500' : ''}`}
              aria-pressed={book.favorite}
              onClick={() => void guarded(() => setFavorite(book.id, !book.favorite))}
              disabled={busy}
            >
              Favorit
            </Button>
          </div>
        </div>

        <form id="edit-book-form" onSubmit={save} className="min-w-0 flex-1 space-y-5">
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Titel</span>
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} required />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm text-muted">Autor</span>
            <input className={inputClass} value={author} onChange={(e) => setAuthor(e.target.value)} />
          </label>

          <div>
            <span className="mb-1.5 block text-sm text-muted">Cover aus Seite erzeugen</span>
            <div className="flex gap-3">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Seite für Cover"
                className={`${inputClass} w-28`}
                value={coverPageInput}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setCoverPageInput(e.target.value.replace(/\D/g, ''))}
              />
              <Button icon={FileText} onClick={() => void coverFromPage()} disabled={busy}>
                Übernehmen
              </Button>
            </div>
          </div>

          <fieldset>
            <legend className="mb-1.5 block text-sm text-muted">Sammlungen</legend>
            <div className="flex flex-wrap gap-2">
              {[...collections]
                .sort((a, b) => a.name.localeCompare(b.name, 'de'))
                .map((c) => {
                  const checked = book.collectionIds.includes(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm transition-colors ${
                        checked ? 'border-accent bg-accent text-accent-contrast' : 'border-border hover:border-muted'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() =>
                          void guarded(() =>
                            setBookCollections(book.id, checked ? book.collectionIds.filter((id) => id !== c.id) : [...book.collectionIds, c.id]),
                          )
                        }
                      />
                      {c.name}
                    </label>
                  );
                })}
              <div className="flex items-center gap-1">
                <input
                  className="h-10 w-40 rounded-full border border-dashed border-border bg-transparent px-4 text-sm outline-none focus:border-accent"
                  placeholder="Neue Sammlung"
                  aria-label="Neue Sammlung für dieses Buch"
                  value={newCollection}
                  onChange={(e) => setNewCollection(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addToNewCollection();
                    }
                  }}
                />
                <IconButton icon={Plus} label="Sammlung anlegen und zuordnen" onClick={addToNewCollection} disabled={!newCollection.trim() || busy} />
              </div>
            </div>
          </fieldset>

          {error && <p className="text-sm text-red-500">{error}</p>}

          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 border-t border-border pt-5 text-sm">
            <dt className="text-muted">Datei</dt>
            <dd className="truncate">{book.fileName}</dd>
            <dt className="text-muted">Umfang</dt>
            <dd>
              {book.pageCount} Seiten · {formatBytes(book.fileSize)}
            </dd>
            <dt className="text-muted">Hinzugefügt</dt>
            <dd>{formatDate(book.addedAt)}</dd>
            <dt className="text-muted">Zuletzt gelesen</dt>
            <dd>{formatDate(book.lastOpenedAt)}</dd>
            <dt className="text-muted">Lesezeit</dt>
            <dd>{formatDuration(book.readingTimeMs)}</dd>
          </dl>
        </form>
      </div>
    </Modal>
  );
}
