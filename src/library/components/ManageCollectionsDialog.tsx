import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Book, Collection } from '../../db/types';
import { Modal } from '../../components/ui/Modal';
import { Button, IconButton } from '../../components/ui/Button';
import { createCollection, deleteCollection, renameCollection } from '../collections';

interface Props {
  collections: readonly Collection[];
  books: readonly Book[];
  onClose: () => void;
}

export const inputClass =
  'h-11 w-full rounded-xl border border-border bg-bg px-4 text-base outline-none transition-colors focus:border-accent';

export function ManageCollectionsDialog({ collections, books, onClose }: Props) {
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unbekannter Fehler');
      return false;
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => createCollection(newName))) setNewName('');
  };

  const sorted = [...collections].sort((a, b) => a.name.localeCompare(b.name, 'de'));

  return (
    <Modal title="Sammlungen" onClose={onClose} width="max-w-xl">
      <form onSubmit={(e) => void create(e)} className="flex gap-3">
        <input
          className={inputClass}
          placeholder="Neue Sammlung"
          aria-label="Name der neuen Sammlung"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <Button type="submit" variant="primary" icon={Plus} disabled={!newName.trim()}>
          Anlegen
        </Button>
      </form>
      {error && <p className="mt-3 text-sm text-red-500">{error}</p>}

      {sorted.length === 0 ? (
        <p className="mt-6 text-sm text-muted">Noch keine Sammlungen. Lege eine an und ordne Bücher über „Buch bearbeiten“ zu.</p>
      ) : (
        <ul className="mt-6 divide-y divide-border rounded-2xl border border-border">
          {sorted.map((c) => {
            const count = books.filter((b) => b.collectionIds.includes(c.id)).length;
            if (editing?.id === c.id) {
              return (
                <li key={c.id} className="flex items-center gap-2 p-2 pl-3">
                  <form
                    className="flex flex-1 items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(() => renameCollection(c.id, editing.name)).then((ok) => ok && setEditing(null));
                    }}
                  >
                    <input
                      className={inputClass}
                      aria-label="Neuer Name"
                      value={editing.name}
                      autoFocus
                      onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                    />
                    <IconButton icon={Check} label="Umbenennen bestätigen" type="submit" />
                  </form>
                  <IconButton icon={X} label="Umbenennen abbrechen" onClick={() => setEditing(null)} />
                </li>
              );
            }
            return (
              <li key={c.id} className="flex items-center gap-2 py-2 pr-2 pl-5">
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="text-sm text-muted tabular-nums">{count === 1 ? '1 Buch' : `${count} Bücher`}</span>
                {confirmId === c.id ? (
                  <>
                    <Button variant="ghost" onClick={() => setConfirmId(null)}>
                      Abbrechen
                    </Button>
                    <Button variant="danger" onClick={() => void run(() => deleteCollection(c.id)).then(() => setConfirmId(null))}>
                      Löschen
                    </Button>
                  </>
                ) : (
                  <>
                    <IconButton icon={Pencil} label={`${c.name} umbenennen`} onClick={() => setEditing({ id: c.id, name: c.name })} />
                    <IconButton icon={Trash2} label={`${c.name} löschen`} onClick={() => setConfirmId(c.id)} />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">Beim Löschen einer Sammlung bleiben die Bücher in der Bibliothek erhalten.</p>
    </Modal>
  );
}
