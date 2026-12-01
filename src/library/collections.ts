import { db } from '../db/db';
import type { Collection } from '../db/types';
import { createId } from './importBooks';

function cleanName(name: string): string {
  const trimmed = name.replace(/\s+/g, ' ').trim();
  if (!trimmed) throw new Error('Der Name darf nicht leer sein.');
  return trimmed;
}

async function assertUnique(name: string, exceptId?: string): Promise<void> {
  const all = await db.collections.toArray();
  if (all.some((c) => c.id !== exceptId && c.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'))) {
    throw new Error(`Die Sammlung „${name}“ existiert bereits.`);
  }
}

export async function createCollection(name: string): Promise<Collection> {
  const clean = cleanName(name);
  await assertUnique(clean);
  const collection: Collection = { id: createId(), name: clean, createdAt: Date.now() };
  await db.collections.add(collection);
  return collection;
}

export async function renameCollection(id: string, name: string): Promise<void> {
  const clean = cleanName(name);
  await assertUnique(clean, id);
  await db.collections.update(id, { name: clean });
}

/** Deletes the collection; its books stay in the library. */
export async function deleteCollection(id: string): Promise<void> {
  await db.transaction('rw', db.collections, db.books, async () => {
    await db.collections.delete(id);
    await db.books
      .where('collectionIds')
      .equals(id)
      .modify((book) => {
        book.collectionIds = book.collectionIds.filter((c) => c !== id);
      });
  });
}

export async function setBookCollections(bookId: string, collectionIds: string[]): Promise<void> {
  await db.books.update(bookId, { collectionIds: [...new Set(collectionIds)], updatedAt: Date.now() });
}

export async function setFavorite(bookId: string, favorite: boolean): Promise<void> {
  await db.books.update(bookId, { favorite, updatedAt: Date.now() });
}
