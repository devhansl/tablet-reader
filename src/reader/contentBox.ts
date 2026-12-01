import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { db } from '../db/db';
import type { PageBox } from '../db/types';
import { clamp } from './layout';

/** Inked area of a page as fractions of its width/height (0..1). */
export interface ContentBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Width of the low-resolution render used for detection. */
const DETECT_WIDTH = 200;
/** A pixel counts as ink below this luminance (0..255). */
const INK_LUMINANCE = 200;
/** A row/column belongs to the content if at least this share of its pixels is ink. */
const MIN_INK = 0.004;
/** Rows/columns this dark at the page edge are scanner shadows, not content. */
const SHADOW_INK = 0.5;

/**
 * Finds the content box in RGBA pixel data. Dark bands at the page edges
 * (scanner shadows, black borders) are skipped. Returns null for blank pages.
 */
export function detectContentBox(data: Uint8ClampedArray, width: number, height: number): ContentBox | null {
  const cols = new Float32Array(width);
  const rows = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lum = 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
      if (lum < INK_LUMINANCE) {
        cols[x]!++;
        rows[y]!++;
      }
    }
  }
  for (let x = 0; x < width; x++) cols[x]! /= height;
  for (let y = 0; y < height; y++) rows[y]! /= width;

  const edges = (ink: Float32Array): [number, number] | null => {
    let start = 0;
    let end = ink.length - 1;
    // Skip edge shadows first, then blank margin.
    while (start <= end && ink[start]! > SHADOW_INK) start++;
    while (end >= start && ink[end]! > SHADOW_INK) end--;
    while (start <= end && ink[start]! < MIN_INK) start++;
    while (end >= start && ink[end]! < MIN_INK) end--;
    return start <= end ? [start, end + 1] : null;
  };

  const h = edges(cols);
  const v = edges(rows);
  if (!h || !v) return null;
  return { left: h[0] / width, right: h[1] / width, top: v[0] / height, bottom: v[1] / height };
}

/**
 * Section offset (-1..1) that puts the centre of the content in the middle of
 * the zoomed page box. Content that is already centred gives 0.
 */
export function centringOffset(box: ContentBox | null, zoom: number): { x: number; y: number } {
  if (!box || zoom <= 1.001) return { x: 0, y: 0 };
  const along = (centre: number) => clamp((zoom * (2 * centre - 1)) / (zoom - 1), -1, 1);
  return { x: along((box.left + box.right) / 2), y: along((box.top + box.bottom) / 2) };
}

/** Margin kept around the content when pages are zoomed to fit (fraction of the page). */
const FIT_MARGIN = 0.035;
export const FIT_MAX_ZOOM = 3;

/** Zoom at which the content (plus a small margin) fills the page; 1 if nothing to gain. */
export function fitZoom(box: ContentBox | null): number {
  if (!box) return 1;
  const w = box.right - box.left + FIT_MARGIN * 2;
  const h = box.bottom - box.top + FIT_MARGIN * 2;
  return clamp(Math.min(1 / w, 1 / h), 1, FIT_MAX_ZOOM);
}

/** Bump when the detection changes, so stored results are recomputed. */
export const DETECTION_VERSION = 1;
const SAVE_DELAY = 1500;

interface DocEntry {
  pages: Map<number, Promise<ContentBox | null>>;
  bookId?: string;
  /** Resolves once the stored results of the book are loaded. */
  ready: Promise<void>;
  unsaved: PageBox[];
  saveTimer?: number;
}

const cache = new WeakMap<PDFDocumentProxy, DocEntry>();

function entryFor(doc: PDFDocumentProxy): DocEntry {
  let entry = cache.get(doc);
  if (!entry) {
    entry = { pages: new Map(), ready: Promise.resolve(), unsaved: [] };
    cache.set(doc, entry);
  }
  return entry;
}

/**
 * Connects an open document to its book: detections already stored for the
 * book are reused (no re-rendering on reopen), new ones are stored.
 */
export function attachDetectionStore(doc: PDFDocumentProxy, bookId: string): void {
  const entry = entryFor(doc);
  if (entry.bookId === bookId) return;
  entry.bookId = bookId;
  entry.ready = db.pageBoxes
    .where('bookId')
    .equals(bookId)
    .toArray()
    .then((rows) => {
      for (const row of rows) if (row.v === DETECTION_VERSION && !entry.pages.has(row.page)) entry.pages.set(row.page, Promise.resolve(row.box));
    })
    .catch(() => {});
}

function queueSave(entry: DocEntry, page: number, box: ContentBox | null): void {
  if (!entry.bookId) return;
  entry.unsaved.push({ bookId: entry.bookId, page, v: DETECTION_VERSION, box });
  window.clearTimeout(entry.saveTimer);
  // Batched: one small write instead of one per page while paging.
  entry.saveTimer = window.setTimeout(() => {
    const rows = entry.unsaved.splice(0);
    if (rows.length) void db.pageBoxes.bulkPut(rows).catch(() => {});
  }, SAVE_DELAY);
}

/** Detects (once per page, then stored) where the content of a page is. */
export async function getContentBox(doc: PDFDocumentProxy, pageNumber: number): Promise<ContentBox | null> {
  const entry = entryFor(doc);
  await entry.ready;
  let pending = entry.pages.get(pageNumber);
  if (!pending) {
    pending = detect(doc, pageNumber)
      .then((box) => {
        queueSave(entry, pageNumber, box);
        return box;
      })
      .catch(() => null);
    entry.pages.set(pageNumber, pending);
  }
  return pending;
}

async function detect(doc: PDFDocumentProxy, pageNumber: number): Promise<ContentBox | null> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: DETECT_WIDTH / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  canvas.width = 0;
  canvas.height = 0;
  return detectContentBox(data, Math.round(viewport.width), Math.round(viewport.height));
}
