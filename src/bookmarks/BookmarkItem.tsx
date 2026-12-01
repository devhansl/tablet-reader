import { useState, type ReactNode } from 'react';
import { BookOpen, Pencil, StickyNote, Trash2 } from 'lucide-react';
import type { Bookmark } from '../db/types';
import { Button, IconButton } from '../components/ui/Button';
import { deleteBookmark, updateBookmark } from './bookmarkRepository';

interface BookmarkItemProps {
  bookmark: Bookmark;
  onOpen: (bookmark: Bookmark) => void;
  /** Optional leading visual, e.g. the book cover in the library-wide list. */
  leading?: ReactNode;
  /** Extra context line, e.g. the book title. */
  context?: string;
}

const fieldClass = 'w-full rounded-xl border border-border bg-bg px-3.5 text-base outline-none transition-colors focus:border-accent';

/** One bookmark: open it, rename it, add a note, delete it. */
export function BookmarkItem({ bookmark, onOpen, leading, context }: BookmarkItemProps) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [title, setTitle] = useState(bookmark.title);
  const [note, setNote] = useState(bookmark.note);

  if (editing) {
    return (
      <form
        className="space-y-3 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void updateBookmark(bookmark.id, { title, note }).then(() => setEditing(false));
        }}
      >
        <input className={`${fieldClass} h-11`} aria-label="Name des Lesezeichens" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        <textarea
          className={`${fieldClass} min-h-28 resize-y py-2.5 leading-relaxed`}
          aria-label="Notiz"
          placeholder="Notiz hinzufügen …"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              setTitle(bookmark.title);
              setNote(bookmark.note);
              setEditing(false);
            }}
          >
            Abbrechen
          </Button>
          <Button variant="primary" type="submit">
            Speichern
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-start gap-2 py-2 pr-2 pl-4">
      <button type="button" onClick={() => onOpen(bookmark)} className="flex min-w-0 flex-1 items-start gap-4 py-1.5 text-left">
        {leading}
        <div className="min-w-0 flex-1">
          {context && <div className="truncate text-xs text-muted">{context}</div>}
          <div className="flex items-baseline gap-3">
            <span className="truncate font-medium">{bookmark.title}</span>
            {bookmark.title !== `Seite ${bookmark.page}` && <span className="shrink-0 text-sm text-muted tabular-nums">S. {bookmark.page}</span>}
          </div>
          {bookmark.note && (
            <p className="mt-1 line-clamp-3 flex gap-1.5 text-sm leading-relaxed whitespace-pre-line text-muted">
              <StickyNote size={14} className="mt-0.5 shrink-0" aria-label="Notiz" />
              <span>{bookmark.note}</span>
            </p>
          )}
        </div>
      </button>
      {confirming ? (
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            Abbrechen
          </Button>
          <Button variant="danger" onClick={() => void deleteBookmark(bookmark.id)}>
            Löschen
          </Button>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-1">
          <Button icon={BookOpen} variant="secondary" className="mr-1 h-10 px-4" onClick={() => onOpen(bookmark)} aria-label={`${bookmark.title} weiterlesen`}>
            Weiterlesen
          </Button>
          <IconButton icon={Pencil} label={`${bookmark.title} bearbeiten`} className="text-muted" onClick={() => setEditing(true)} />
          <IconButton icon={Trash2} label={`${bookmark.title} löschen`} className="text-muted" onClick={() => setConfirming(true)} />
        </div>
      )}
    </div>
  );
}
