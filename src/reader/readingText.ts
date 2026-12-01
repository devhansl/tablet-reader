import type { PDFDocumentProxy } from '../pdf/pdfjs';

/** A positioned piece of text as pdf.js reports it (PDF units, y grows upwards). */
export interface TextPiece {
  str: string;
  x: number;
  y: number;
  /** Font size. */
  size: number;
  width: number;
}

interface Line {
  x: number;
  right: number;
  y: number;
  size: number;
  text: string;
}

/** Smaller than this share of the body text size: captions, footnotes, credits – not read aloud. */
const SMALL_TEXT = 0.88;
/** Paragraphs starting like this describe a picture. */
const CAPTION = /^(Abb\.?|Abbildung|Bild|Fig\.?|Figur|Tafel|Foto|Illustration)\s*\d/i;
/** Line starts further apart than this share of the page width belong to different columns. */
const COLUMN_GAP = 0.15;

/** Font size carrying most of the characters: the body text. */
function bodySize(pieces: readonly TextPiece[]): number {
  const chars = new Map<number, number>();
  for (const p of pieces) {
    const key = Math.round(p.size * 2) / 2;
    chars.set(key, (chars.get(key) ?? 0) + p.str.length);
  }
  let best = 0;
  let max = -1;
  for (const [size, count] of chars) if (count > max) [best, max] = [size, count];
  return best;
}

function toLines(pieces: readonly TextPiece[]): Line[] {
  const sorted = [...pieces].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const p of sorted) {
    // Same baseline and continuing to the right (not a piece of the other column).
    const line = lines.find((l) => Math.abs(l.y - p.y) < p.size * 0.35 && p.x >= l.right - p.size && p.x - l.right < p.size * 1.2);
    if (line) {
      line.text += (line.text.endsWith(' ') || p.str.startsWith(' ') || p.x - line.right < p.size * 0.1 ? '' : ' ') + p.str;
      line.right = Math.max(line.right, p.x + p.width);
      line.size = Math.max(line.size, p.size);
    } else {
      lines.push({ x: p.x, right: p.x + p.width, y: p.y, size: p.size, text: p.str });
    }
  }
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}

/** Column of each line: clusters of line starts that hold several lines; stray starts join the column to their left. */
function columnsOf(lines: readonly Line[], pageWidth: number): number[] {
  const starts = [...new Set(lines.map((l) => Math.round(l.x)))].sort((a, b) => a - b);
  const clusters: Array<{ from: number; count: number }> = [];
  for (const x of starts) {
    const last = clusters.at(-1);
    const count = lines.filter((l) => Math.round(l.x) === x).length;
    if (last && x - last.from < pageWidth * COLUMN_GAP) last.count += count;
    else clusters.push({ from: x, count });
  }
  const columns = clusters.filter((c, i) => i === 0 || c.count >= 2).map((c) => c.from);
  return lines.map((l) => {
    let index = 0;
    columns.forEach((from, i) => {
      if (l.x >= from - pageWidth * 0.02) index = i;
    });
    return index;
  });
}

/**
 * The text of a page as it is read: body text in reading order (column by
 * column, top to bottom); picture captions, small print and page numbers left out.
 */
export function readingTextFrom(pieces: readonly TextPiece[], pageWidth: number, documentBody?: number): string {
  const visible = pieces.filter((p) => p.str.trim());
  if (visible.length === 0) return '';
  // The book's body size: a page holding only captions must not count them as body text.
  const body = Math.max(bodySize(visible), documentBody ?? 0);
  // Space pieces stay: in justified text they bridge the wide gaps between words.
  const lines = toLines(pieces.filter((p) => p.str && p.size >= body * SMALL_TEXT));
  const columns = columnsOf(lines, pageWidth);
  const ordered = lines.map((line, i) => ({ line, column: columns[i]! })).sort((a, b) => a.column - b.column || b.line.y - a.line.y);

  const paragraphs: string[][] = [];
  let previous: { line: Line; column: number } | null = null;
  for (const entry of ordered) {
    const gap = previous ? previous.line.y - entry.line.y : Infinity;
    if (!previous || previous.column !== entry.column || gap > entry.line.size * 1.75) paragraphs.push([]);
    paragraphs.at(-1)!.push(entry.line.text);
    previous = entry;
  }

  return paragraphs
    .filter((p) => !CAPTION.test(p[0]!))
    .map((p) => p.filter((text) => !/^[\d\s.\-–—]+$/.test(text)))
    .filter((p) => p.length > 0)
    .map((p) => p.reduce((all, text) => (/[\p{L}]-$/u.test(all) && /^\p{Ll}/u.test(text) ? all.slice(0, -1) + text : `${all} ${text}`)).trim())
    // Recognition noise from pictures ("v- •• •", "z m"): no real word at all.
    .filter((text) => /\p{L}{3,}/u.test(text))
    .join('\n\n');
}

/**
 * Marked content of accessible ("tagged") PDFs that is not read aloud: picture captions,
 * figures and artifacts (running headers/footers, page numbers, decorations).
 */
const NOT_READ = new Set(['Caption', 'Figure', 'Artifact']);

/** pdf.js text items, with markers around tagged content when the PDF has them. */
interface MarkedItem {
  type?: string;
  tag?: string;
}

/** Pieces outside picture captions, figures and artifacts (as far as the PDF marks them). */
export function readablePieces<T>(items: ReadonlyArray<T | MarkedItem>): T[] {
  const open: boolean[] = [];
  const out: T[] = [];
  for (const item of items) {
    const marker = item as MarkedItem;
    if (marker.type === 'beginMarkedContent' || marker.type === 'beginMarkedContentProps') {
      open.push(NOT_READ.has(marker.tag ?? ''));
      continue;
    }
    if (marker.type === 'endMarkedContent') {
      open.pop();
      continue;
    }
    if (!open.includes(true)) out.push(item as T);
  }
  return out;
}

async function pagePieces(doc: PDFDocumentProxy, pageNumber: number) {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent({ includeMarkedContent: true });
  const pieces: TextPiece[] = [];
  for (const item of readablePieces(content.items)) {
    if (!('str' in item)) continue;
    const [a, b, c, d, x, y] = item.transform as number[];
    pieces.push({ str: item.str, x: x!, y: y!, size: Math.hypot(c!, d!) || Math.hypot(a!, b!), width: item.width });
  }
  return { pieces, width: page.getViewport({ scale: 1 }).width };
}

const SAMPLE_PAGES = 12;
const bodySizes = new WeakMap<PDFDocumentProxy, Promise<number>>();

/** Body text size of the whole book, from a sample of pages spread over it. */
export function documentBodySize(doc: PDFDocumentProxy): Promise<number> {
  let size = bodySizes.get(doc);
  if (!size) {
    size = (async () => {
      const count = doc.numPages;
      const pages = [...new Set(Array.from({ length: Math.min(SAMPLE_PAGES, count) }, (_, i) => 1 + Math.floor(((i + 0.5) * count) / Math.min(SAMPLE_PAGES, count))))];
      const all: TextPiece[] = [];
      for (const p of pages) all.push(...(await pagePieces(doc, p).catch(() => ({ pieces: [] }))).pieces.filter((piece) => piece.str.trim()));
      return all.length ? bodySize(all) : 0;
    })();
    bodySizes.set(doc, size);
  }
  return size;
}

/** Reading text of a PDF page (see readingTextFrom); hasText is false for pages without a text layer (scans). */
export async function readingText(doc: PDFDocumentProxy, pageNumber: number): Promise<{ text: string; hasText: boolean }> {
  const [{ pieces, width }, body] = await Promise.all([pagePieces(doc, pageNumber), documentBodySize(doc)]);
  return { text: readingTextFrom(pieces, width, body), hasText: pieces.some((p) => /\p{L}/u.test(p.str)) };
}
