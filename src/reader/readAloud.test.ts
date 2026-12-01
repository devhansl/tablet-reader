import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { speechChunks, useReadAloud } from './readAloud';

describe('speechChunks', () => {
  it('groups sentences, joins words hyphenated across lines and splits overlong sentences', () => {
    expect(speechChunks('  Es war ein- mal ein König.  Er hatte drei Töchter! ')).toEqual(['Es war einmal ein König. Er hatte drei Töchter!']);
    const long = Array.from({ length: 30 }, (_, i) => `Satz Nummer ${i} ist hier.`).join(' ');
    const chunks = speechChunks(long);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.length <= 240)).toBe(true);
    expect(chunks.join(' ')).toBe(long);
    const run = `${'wort, '.repeat(80)}ende.`;
    expect(speechChunks(run).every((c) => c.length <= 240)).toBe(true);
    expect(speechChunks('   ')).toEqual([]);
  });
});

describe('useReadAloud', () => {
  const spoken: string[] = [];
  const texts: Record<number, string> = { 1: 'Seite eins.', 2: 'Seite zwei.', 3: 'Seite drei.' };
  const doc = {
    getPage: async (n: number) => ({ getTextContent: async () => ({ items: [{ str: texts[n] ?? '', hasEOL: false }] }) }),
  } as unknown as PDFDocumentProxy;

  beforeEach(() => {
    spoken.length = 0;
    class Utterance {
      lang = '';
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [{ lang: 'de-DE', localService: true }],
        cancel: vi.fn(),
        speak: (u: Utterance) => {
          spoken.push(u.text);
          setTimeout(() => u.onend?.(), 0);
        },
      },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as unknown as Record<string, unknown>).speechSynthesis;
  });

  it('reads page after page and turns when the next page is not on screen', async () => {
    const goTo = vi.fn();
    const { result } = renderHook(() => useReadAloud({ doc, pageCount: 3, firstVisible: 1, lastVisible: 2, goTo, onMessage: () => {} }));
    expect(result.current.supported).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.speaking).toBe(true);
    await waitFor(() => expect(result.current.speaking).toBe(false));
    expect(spoken).toEqual(['Seite eins.', 'Seite zwei.', 'Seite drei.']);
    // Pages 1–2 were on screen; page 3 needed turning.
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo).toHaveBeenCalledWith(3);
  });

  it('explains when the pages hold no text (scanned images)', async () => {
    const empty = { getPage: async () => ({ getTextContent: async () => ({ items: [] }) }) } as unknown as PDFDocumentProxy;
    const onMessage = vi.fn();
    const { result } = renderHook(() => useReadAloud({ doc: empty, pageCount: 9, firstVisible: 1, lastVisible: 1, goTo: () => {}, onMessage }));
    act(() => result.current.toggle());
    await waitFor(() => expect(onMessage).toHaveBeenCalledWith(expect.stringContaining('keinen Text')));
    expect(result.current.speaking).toBe(false);
    expect(spoken).toEqual([]);
  });

  it('stops on a second tap', async () => {
    const { result } = renderHook(() => useReadAloud({ doc, pageCount: 3, firstVisible: 1, lastVisible: 1, goTo: () => {}, onMessage: () => {} }));
    act(() => result.current.toggle());
    act(() => result.current.toggle());
    expect(result.current.speaking).toBe(false);
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
  });
});
