import { describe, expect, it } from 'vitest';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { findInText, flattenOutline, loadOutline, searchDocument, type SearchHit } from './docNavigation';

describe('findInText', () => {
  it('finds all matches, ignoring case and accents, with a snippet around each', () => {
    const text = 'Das Mädchen ging zum Brunnen. Später kam das MADCHEN zurück.';
    const hits = findInText(text, 'madchen', 7);
    expect(hits).toHaveLength(2);
    expect(hits[0]!.page).toBe(7);
    expect(hits[0]!.snippet.slice(hits[0]!.start, hits[0]!.end)).toBe('Mädchen');
    expect(hits[1]!.snippet.slice(hits[1]!.start, hits[1]!.end)).toBe('MADCHEN');
  });

  it('shortens long text around the match and collapses whitespace', () => {
    const text = `${'a '.repeat(100)}Treffer\n\nhier${' b'.repeat(100)}`;
    const [hit] = findInText(text, 'treffer hier', 1);
    expect(hit!.snippet.startsWith('… ')).toBe(true);
    expect(hit!.snippet.endsWith(' …')).toBe(true);
    expect(hit!.snippet.slice(hit!.start, hit!.end)).toBe('Treffer hier');
  });

  it('returns nothing for empty queries', () => {
    expect(findInText('text', '   ', 1)).toEqual([]);
  });
});

describe('flattenOutline', () => {
  it('flattens nested chapters depth-first and resolves pages', async () => {
    const outline = [
      { title: 'Teil 1', dest: 'd1', items: [{ title: ' Kapitel  1 ', dest: 'd2', items: [] }] },
      { title: 'Anhang', dest: 'missing', items: [] },
    ];
    const pages: Record<string, number> = { d1: 1, d2: 3 };
    const entries = await flattenOutline(outline, async (d) => pages[d as string] ?? null);
    expect(entries).toEqual([
      { title: 'Teil 1', page: 1, depth: 0 },
      { title: 'Kapitel 1', page: 3, depth: 1 },
      { title: 'Anhang', page: null, depth: 0 },
    ]);
  });

  it('resolves named and explicit destinations of a PDF', async () => {
    const doc = {
      getOutline: async () => [
        { title: 'Named', dest: 'chap2', items: [] },
        { title: 'Explicit', dest: [{ num: 9, gen: 0 }, { name: 'Fit' }], items: [] },
      ],
      getDestination: async (name: string) => (name === 'chap2' ? [{ num: 5, gen: 0 }, { name: 'XYZ' }] : null),
      getPageIndex: async (ref: { num: number }) => (ref.num === 5 ? 1 : 7),
    } as unknown as PDFDocumentProxy;
    expect(await loadOutline(doc)).toEqual([
      { title: 'Named', page: 2, depth: 0 },
      { title: 'Explicit', page: 8, depth: 0 },
    ]);
  });
});

describe('searchDocument', () => {
  const docWith = (texts: string[]) =>
    ({
      numPages: texts.length,
      getPage: async (n: number) => ({ getTextContent: async () => ({ items: [{ str: texts[n - 1], hasEOL: false }] }) }),
    }) as unknown as PDFDocumentProxy;

  it('searches every page and reports the hits', async () => {
    let last: SearchHit[] = [];
    let found = false;
    await searchDocument(docWith(['Anfang', 'Der Schatz liegt hier', 'Ende', 'Noch ein Schatz']), 'schatz', (_p, hits, textFound) => {
      last = hits;
      found = textFound;
    }, new AbortController().signal);
    expect(last.map((h) => h.page)).toEqual([2, 4]);
    expect(found).toBe(true);
  });

  it('recognises documents without a text layer', async () => {
    let found = true;
    await searchDocument(docWith(['', '']), 'x', (_p, _h, textFound) => (found = textFound), new AbortController().signal);
    expect(found).toBe(false);
  });
});
