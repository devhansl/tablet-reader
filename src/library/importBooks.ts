import { db } from '../db/db';
import type { Book } from '../db/types';
import type { PdfInfo } from '../pdf/extract';

export type PdfExtractor = (file: Blob) => Promise<PdfInfo>;

export type ImportOutcome =
  | { status: 'imported'; fileName: string; book: Book }
  | { status: 'duplicate'; fileName: string; existingTitle: string }
  | { status: 'failed'; fileName: string; reason: string };

export function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export function titleFromFileName(name: string): string {
  return (
    name
      .replace(/\.pdf$/i, '')
      .replace(/[_]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Unbenannt'
  );
}

/** SHA-256 where available (secure contexts), otherwise a cheap fallback key. */
export async function fingerprint(file: File, data: ArrayBuffer): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `fallback:${file.name}:${file.size}:${file.lastModified}`;
}

export function createId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]; // %PDF

function looksLikePdf(data: ArrayBuffer): boolean {
  // The header may be preceded by up to 1024 bytes of junk.
  const bytes = new Uint8Array(data, 0, Math.min(1024, data.byteLength));
  outer: for (let i = 0; i <= bytes.length - PDF_MAGIC.length; i++) {
    for (let j = 0; j < PDF_MAGIC.length; j++) if (bytes[i + j] !== PDF_MAGIC[j]) continue outer;
    return true;
  }
  return false;
}

/** Validates the PDF header and returns the content fingerprint (null if not a PDF). */
async function inspect(file: File): Promise<string | null> {
  const data = await file.arrayBuffer();
  return looksLikePdf(data) ? fingerprint(file, data) : null;
}

export async function importPdf(file: File, extract: PdfExtractor): Promise<ImportOutcome> {
  const fileName = file.name;
  if (!isPdfFile(file)) return { status: 'failed', fileName, reason: 'Keine PDF-Datei' };

  try {
    // The full buffer is only needed for the header check and the hash; it is released afterwards.
    const hash = await inspect(file);
    if (hash === null) return { status: 'failed', fileName, reason: 'Datei ist kein gültiges PDF' };
    const existing = await db.books.where('hash').equals(hash).first();
    if (existing) return { status: 'duplicate', fileName, existingTitle: existing.title };

    const info = await extract(file);
    const now = Date.now();
    const book: Book = {
      id: createId(),
      title: info.title || titleFromFileName(fileName),
      author: info.author,
      fileName,
      fileSize: file.size,
      hash,
      pageCount: info.pageCount,
      pageAspect: info.pageAspect,
      addedAt: now,
      updatedAt: now,
      lastOpenedAt: null,
      currentPage: 1,
      progress: 0,
      coverVersion: 1,
      favorite: false,
      collectionIds: [],
      readingTimeMs: 0,
    };

    await db.transaction('rw', db.books, db.files, db.covers, async () => {
      await db.books.add(book);
      await db.files.add({ bookId: book.id, blob: file });
      await db.covers.add({ bookId: book.id, blob: info.cover, custom: false });
    });
    return { status: 'imported', fileName, book };
  } catch (error) {
    const quota = error instanceof Error && /quota/i.test(`${error.name} ${error.message}`);
    return {
      status: 'failed',
      fileName,
      reason: quota ? 'Nicht genügend Speicherplatz' : 'PDF konnte nicht gelesen werden',
    };
  }
}

/** Imports files sequentially to keep memory usage bounded. */
export async function importPdfs(
  files: readonly File[],
  extract: PdfExtractor,
  onProgress?: (done: number, total: number, current: string) => void,
): Promise<ImportOutcome[]> {
  const results: ImportOutcome[] = [];
  for (const [index, file] of files.entries()) {
    onProgress?.(index, files.length, file.name);
    results.push(await importPdf(file, extract));
  }
  onProgress?.(files.length, files.length, '');
  return results;
}
