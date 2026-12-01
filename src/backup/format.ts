import type { Book, Bookmark, Collection, ReadingDay } from '../db/types';

/**
 * Backup file layout (version 1):
 *
 *   bytes 0..7    ASCII magic "FOLIOBK1"
 *   bytes 8..15   manifest length in bytes (uint64, little endian)
 *   bytes 16..    manifest (UTF-8 JSON)
 *   then          payload: all PDF and cover blobs, concatenated
 *
 * Blob references in the manifest are offsets into the payload. Reading uses
 * Blob.slice, so restoring never loads the whole file into memory.
 */
export const BACKUP_MAGIC = 'FOLIOBK1';
export const BACKUP_VERSION = 1;
export const BACKUP_EXTENSION = '.rmh';
/** Extension of backups made before the rename; still restorable. */
export const LEGACY_BACKUP_EXTENSION = '.folio';
const HEADER_SIZE = 16;

export interface BlobRef {
  offset: number;
  size: number;
  type: string;
}

export interface BackupBookEntry {
  book: Book;
  file: BlobRef;
  cover: (BlobRef & { custom: boolean }) | null;
}

export interface BackupManifest {
  format: 'folio-backup';
  version: number;
  createdAt: number;
  books: BackupBookEntry[];
  collections: Collection[];
  bookmarks: Bookmark[];
  readingDays: ReadingDay[];
  /** App preferences from localStorage (theme, library view …). */
  settings: Record<string, string>;
}

export interface BackupSource {
  createdAt: number;
  books: { book: Book; file: Blob; cover: { blob: Blob; custom: boolean } | null }[];
  collections: Collection[];
  bookmarks: Bookmark[];
  readingDays: ReadingDay[];
  settings: Record<string, string>;
}

/** Assembles the backup as a Blob without copying the PDF data. */
export function writeBackup(source: BackupSource): Blob {
  const parts: Blob[] = [];
  let offset = 0;
  const ref = (blob: Blob): BlobRef => {
    const r = { offset, size: blob.size, type: blob.type };
    parts.push(blob);
    offset += blob.size;
    return r;
  };

  const manifest: BackupManifest = {
    format: 'folio-backup',
    version: BACKUP_VERSION,
    createdAt: source.createdAt,
    books: source.books.map(({ book, file, cover }) => ({
      book,
      file: ref(file),
      cover: cover ? { ...ref(cover.blob), custom: cover.custom } : null,
    })),
    collections: source.collections,
    bookmarks: source.bookmarks,
    readingDays: source.readingDays,
    settings: source.settings,
  };

  const json = new TextEncoder().encode(JSON.stringify(manifest));
  const header = new Uint8Array(HEADER_SIZE);
  header.set(new TextEncoder().encode(BACKUP_MAGIC), 0);
  new DataView(header.buffer).setBigUint64(8, BigInt(json.byteLength), true);
  return new Blob([header, json, ...parts], { type: 'application/octet-stream' });
}

export class BackupError extends Error {
  override name = 'BackupError';
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkRef(ref: unknown, payloadSize: number, what: string): asserts ref is BlobRef {
  if (
    !isObject(ref) ||
    typeof ref.offset !== 'number' ||
    typeof ref.size !== 'number' ||
    ref.offset < 0 ||
    ref.size < 0 ||
    ref.offset + ref.size > payloadSize
  ) {
    throw new BackupError(`Die Sicherung ist unvollständig (${what}).`);
  }
}

/** Structural validation of an untrusted manifest. */
export function validateManifest(value: unknown, payloadSize: number): BackupManifest {
  if (!isObject(value) || value.format !== 'folio-backup') throw new BackupError('Die Datei ist keine readmehard-Sicherung.');
  if (typeof value.version !== 'number' || value.version > BACKUP_VERSION) {
    throw new BackupError('Diese Sicherung stammt aus einer neueren App-Version.');
  }
  for (const key of ['books', 'collections', 'bookmarks', 'readingDays'] as const) {
    if (!Array.isArray(value[key])) throw new BackupError('Die Sicherung ist beschädigt.');
  }
  for (const entry of value.books as unknown[]) {
    if (!isObject(entry) || !isObject(entry.book) || typeof entry.book.id !== 'string' || typeof entry.book.title !== 'string') {
      throw new BackupError('Die Sicherung enthält ein ungültiges Buch.');
    }
    checkRef(entry.file, payloadSize, `PDF von „${entry.book.title}“`);
    if (entry.cover !== null) checkRef(entry.cover, payloadSize, `Cover von „${entry.book.title}“`);
  }
  if (!isObject(value.settings)) value.settings = {};
  return value as unknown as BackupManifest;
}

export interface ParsedBackup {
  manifest: BackupManifest;
  /** Total size of the backup file in bytes. */
  size: number;
  /** Lazily slices a referenced blob out of the backup file. */
  blob: (ref: BlobRef) => Blob;
}

export async function readBackup(file: Blob): Promise<ParsedBackup> {
  if (file.size < HEADER_SIZE) throw new BackupError('Die Datei ist keine readmehard-Sicherung.');
  const header = new Uint8Array(await file.slice(0, HEADER_SIZE).arrayBuffer());
  if (new TextDecoder().decode(header.slice(0, 8)) !== BACKUP_MAGIC) throw new BackupError('Die Datei ist keine readmehard-Sicherung.');
  const manifestLength = Number(new DataView(header.buffer).getBigUint64(8, true));
  const payloadStart = HEADER_SIZE + manifestLength;
  if (payloadStart > file.size) throw new BackupError('Die Sicherung ist unvollständig.');

  let raw: unknown;
  try {
    raw = JSON.parse(await file.slice(HEADER_SIZE, payloadStart).text());
  } catch {
    throw new BackupError('Die Sicherung ist beschädigt.');
  }
  const manifest = validateManifest(raw, file.size - payloadStart);
  return {
    manifest,
    size: file.size,
    blob: (ref) => file.slice(payloadStart + ref.offset, payloadStart + ref.offset + ref.size, ref.type),
  };
}
