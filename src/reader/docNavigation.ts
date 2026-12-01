import type { PDFDocumentProxy } from '../pdf/pdfjs';

/* ---------- Table of contents (PDF outline) ---------- */

export interface OutlineEntry {
  title: string;
  /** 1-based page, null if the target could not be resolved. */
  page: number | null;
  depth: number;
}

interface RawOutlineItem {
  title: string;
  dest: string | unknown[] | null;
  items: RawOutlineItem[];
}

/** Flattens the nested outline (depth-first) and resolves each target page. */
export async function flattenOutline(
  items: readonly RawOutlineItem[],
  resolve: (dest: RawOutlineItem['dest']) => Promise<number | null>,
  depth = 0,
): Promise<OutlineEntry[]> {
  const result: OutlineEntry[] = [];
  for (const item of items) {
    result.push({ title: item.title.replace(/\s+/g, ' ').trim() || 'Ohne Titel', page: await resolve(item.dest).catch(() => null), depth });
    if (item.items?.length) result.push(...(await flattenOutline(item.items, resolve, depth + 1)));
  }
  return result;
}

/** Reads the PDF's own table of contents; empty if the document has none. */
export async function loadOutline(doc: PDFDocumentProxy): Promise<OutlineEntry[]> {
  const outline = (await doc.getOutline()) as unknown as RawOutlineItem[] | null;
  if (!outline?.length) return [];
  return flattenOutline(outline, async (dest) => {
    const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    const ref = Array.isArray(explicit) ? explicit[0] : null;
    if (ref == null) return null;
    // A destination points either to a page reference or directly to a page index.
    if (typeof ref === 'number') return ref + 1;
    return (await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1;
  });
}

/* ---------- Full-text search ---------- */

export interface SearchHit {
  page: number;
  /** Text around the match; the match itself is `snippet.slice(start, end)`. */
  snippet: string;
  start: number;
  end: number;
}

const SNIPPET_CONTEXT = 40;
export const MAX_HITS = 300;

/** Lower-case and strip accents/hyphenation so "Mädchen" finds "madchen". */
function normalise(text: string): string {
  return text.normalize('NFKD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/** All matches of `query` in the text of one page, with a short snippet each. */
export function findInText(text: string, query: string, page: number): SearchHit[] {
  const needle = normalise(query.trim()).replace(/\s+/g, ' ');
  if (!needle) return [];
  // Normalising may change lengths (decomposed accents, collapsed whitespace), so map
  // positions back. Line breaks count as spaces, so phrases are found across lines.
  const map: number[] = [];
  let haystack = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      if (haystack.endsWith(' ')) continue;
      map.push(i);
      haystack += ' ';
      continue;
    }
    const n = normalise(ch);
    for (let k = 0; k < n.length; k++) map.push(i);
    haystack += n;
  }
  const hits: SearchHit[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    const s = map[at]!;
    const e = (map[at + needle.length - 1] ?? s) + 1;
    const begin = Math.max(0, s - SNIPPET_CONTEXT);
    const finish = Math.min(text.length, e + SNIPPET_CONTEXT);
    const prefix = begin > 0 ? '… ' : '';
    const snippet = `${prefix}${text.slice(begin, finish).replace(/\s+/g, ' ')}${finish < text.length ? ' …' : ''}`;
    // Recompute offsets inside the cleaned snippet.
    const cleanedBefore = text.slice(begin, s).replace(/\s+/g, ' ');
    const cleanedMatch = text.slice(s, e).replace(/\s+/g, ' ');
    const start = prefix.length + cleanedBefore.length;
    hits.push({ page, snippet, start, end: start + cleanedMatch.length });
    from = at + needle.length;
  }
  return hits;
}

/** Plain text of a page (text layer); empty for scanned images without OCR. */
export async function pageText(doc: PDFDocumentProxy, pageNumber: number): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    text += item.str;
    text += item.hasEOL ? '\n' : item.str.endsWith('-') ? '' : ' ';
  }
  return text;
}

/**
 * Searches the whole document page by page. Reports progress and stops early
 * when `signal` is aborted or MAX_HITS is reached.
 */
export async function searchDocument(
  doc: PDFDocumentProxy,
  query: string,
  onProgress: (page: number, hits: SearchHit[], textFound: boolean) => void,
  signal: AbortSignal,
): Promise<void> {
  const hits: SearchHit[] = [];
  let textFound = false;
  for (let p = 1; p <= doc.numPages; p++) {
    if (signal.aborted) return;
    const text = await pageText(doc, p).catch(() => '');
    if (text.trim()) textFound = true;
    hits.push(...findInText(text, query, p));
    if (hits.length >= MAX_HITS || p === doc.numPages || p % 10 === 0) onProgress(p, hits.slice(0, MAX_HITS), textFound);
    if (hits.length >= MAX_HITS) return;
  }
}
