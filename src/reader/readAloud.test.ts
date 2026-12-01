import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { Speaker } from '../tts/speakers';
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

/** Page n holds body text (size 10) and a caption (size 8). */
function makeDoc(texts: Record<number, string | null>): PDFDocumentProxy {
  return {
    numPages: Object.keys(texts).length,
    getPage: async (n: number) => ({
      getViewport: () => ({ width: 600, height: 800 }),
      getTextContent: async () => ({
        items:
          texts[n] === null
            ? []
            : [
                { str: texts[n] ?? '', transform: [10, 0, 0, 10, 50, 700], width: 300 },
                { str: 'Abb. 3 Ein Bild, das nicht gelesen wird.', transform: [8, 0, 0, 8, 50, 300], width: 200 },
              ],
    }),
    }),
  } as unknown as PDFDocumentProxy;
}

function fakeSpeaker() {
  const spoken: string[] = [];
  const prepared: string[] = [];
  const speaker: Speaker = {
    speak: async (text) => {
      spoken.push(text);
      await new Promise((r) => setTimeout(r, 0));
      return true;
    },
    prepare: (text) => prepared.push(text),
    cancel: vi.fn(),
  };
  return { speaker, spoken, prepared };
}

describe('useReadAloud', () => {
  it('reads body text page after page, skips captions, turns when needed and prepares ahead', async () => {
    const doc = makeDoc({ 1: 'Seite eins.', 2: 'Seite zwei.', 3: 'Seite drei.' });
    const { speaker, spoken, prepared } = fakeSpeaker();
    const goTo = vi.fn();
    const { result } = renderHook(() =>
      useReadAloud({ doc, pageCount: 3, firstVisible: 1, lastVisible: 2, goTo, onMessage: () => {}, getSpeaker: async () => speaker }),
    );
    act(() => result.current.toggle());
    expect(result.current.speaking).toBe(true);
    await waitFor(() => expect(result.current.speaking).toBe(false));
    expect(spoken).toEqual(['Seite eins.', 'Seite zwei.', 'Seite drei.']);
    expect(prepared).toEqual(expect.arrayContaining(['Seite zwei.', 'Seite drei.']));
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo).toHaveBeenCalledWith(3);
  });

  it('explains when the pages hold no text layer (scans)', async () => {
    const doc = makeDoc({ 1: null, 2: null, 3: null, 4: null });
    const { speaker, spoken } = fakeSpeaker();
    const onMessage = vi.fn();
    const { result } = renderHook(() =>
      useReadAloud({ doc, pageCount: 4, firstVisible: 1, lastVisible: 1, goTo: () => {}, onMessage, getSpeaker: async () => speaker }),
    );
    act(() => result.current.toggle());
    await waitFor(() => expect(onMessage).toHaveBeenCalledWith(expect.stringContaining('keinen Text')));
    expect(result.current.speaking).toBe(false);
    expect(spoken).toEqual([]);
  });

  it('stops on a second tap', async () => {
    const doc = makeDoc({ 1: 'Eins.', 2: 'Zwei.' });
    const { speaker } = fakeSpeaker();
    const { result } = renderHook(() =>
      useReadAloud({ doc, pageCount: 2, firstVisible: 1, lastVisible: 1, goTo: () => {}, onMessage: () => {}, getSpeaker: async () => speaker }),
    );
    act(() => result.current.toggle());
    await waitFor(() => expect(speaker.cancel).toHaveBeenCalledTimes(0));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
      result.current.toggle();
    });
    expect(result.current.speaking).toBe(false);
    expect(speaker.cancel).toHaveBeenCalled();
  });
});
