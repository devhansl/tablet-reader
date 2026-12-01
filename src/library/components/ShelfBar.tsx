import { FolderCog, Heart, Library } from 'lucide-react';
import type { Book, Collection } from '../../db/types';
import { inShelf, SHELF_ALL, SHELF_FAVORITES, type Shelf } from '../query';

interface ShelfBarProps {
  books: readonly Book[];
  collections: readonly Collection[];
  shelf: Shelf;
  onChange: (shelf: Shelf) => void;
  onManage: () => void;
}

/** Shelves: all books, favorites and the user's collections. */
export function ShelfBar({ books, collections, shelf, onChange, onManage }: ShelfBarProps) {
  const shelves = [
    { id: SHELF_ALL, label: 'Alle Bücher', icon: Library },
    { id: SHELF_FAVORITES, label: 'Favoriten', icon: Heart },
    ...collections.map((c) => ({ id: c.id, label: c.name, icon: null })),
  ];

  return (
    <div className="flex items-center gap-2 overflow-x-auto px-10 pb-2 lg:px-14 [scrollbar-width:none]">
      <div role="radiogroup" aria-label="Regal" className="flex items-center gap-2">
        {shelves.map(({ id, label, icon: Icon }) => {
          const selected = id === shelf;
          const count = books.filter((b) => inShelf(b, id)).length;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(id)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors ${
                selected ? 'border-text bg-text text-bg' : 'border-border text-muted hover:border-muted hover:text-text'
              }`}
            >
              {Icon && <Icon size={16} strokeWidth={1.9} aria-hidden="true" />}
              {label}
              <span className={`tabular-nums ${selected ? 'opacity-70' : 'opacity-60'}`}>{count}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onManage}
        className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium whitespace-nowrap text-muted hover:bg-surface-2 hover:text-text"
      >
        <FolderCog size={16} strokeWidth={1.9} aria-hidden="true" />
        Sammlungen verwalten
      </button>
    </div>
  );
}
