import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { PlayResult, Speaker } from '../tts/speakers';
import { continuesOnNextPage, leadingSentence, locate, speechChunks, useReadAloud } from './readAloud';

describe('speechChunks', () => {
  it('groups sentences, joins words hyphenated across lines and splits overlong sentences', () => {
    expect(speechChunks('  Es war ein- mal ein König.  Er hatte drei Töchter! ')).toEqual(['Es war einmal ein König. Er hatte drei Töchter!']);
    const long = Array.from({ length: 30 }, (_, i) => `Satz Nummer ${i} ist hier.`).join(' ');
    const chunks = speechChunks(long);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.length <= 240)).toBe(true);
    expect(chunks.join(' ')).toBe(long);
    expect(speechChunks(`${'wort, '.repeat(80)}ende.`).every((c) => c.length <= 240)).toBe(true);
    expect(speechChunks('Eins. Zwei. Drei.', 6)).toEqual(['Eins.', 'Zwei.', 'Drei.']);
    // A short first chunk lets the voice start sooner.
    expect(speechChunks('Eins zwei. Drei vier. Fünf sechs.', 40, 10)).toEqual(['Eins zwei.', 'Drei vier. Fünf sechs.']);
    expect(speechChunks('   ')).toEqual([]);
  });

  it('recognises a sentence running onto the next page', () => {
    expect(continuesOnNextPage('Er ging nach Hause.')).toBe(false);
    expect(continuesOnNextPage('Er sagte: «Komm!»')).toBe(false);
    expect(continuesOnNextPage('Er ging nach')).toBe(true);
    expect(continuesOnNextPage('Er ging nach Hau-')).toBe(true);
    expect(leadingSentence('se zurück. Dann schlief er.')).toBe('se zurück.'.length);
    expect(leadingSentence('ohne Satzende')).toBe(0);
  });

  it('locates a time within the chunks of a page', () => {
    expect(locate([4, 6, 5], 0)).toEqual({ index: 0, offset: 0 });
    expect(locate([4, 6, 5], 7)).toEqual({ index: 1, offset: 3 });
    expect(locate([4, 6, 5], 15)).toEqual({ index: 3, offset: 0 });
    expect(locate([4, 6, 5], -3)).toEqual({ index: 0, offset: 0 });
  });
});

/** Page n: body text (size 10) and a caption (size 8, never read). */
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

/**
 * A controllable voice: every chunk lasts 10 s; play() waits until the test lets it end
 * (finish()) or it is stopped.
 */
function fakeSpeaker(maxChunk = 6) {
  const plays: Array<{ text: string; offset: number }> = [];
  const prepared: string[] = [];
  let end: ((r: PlayResult) => void) | null = null;
  let position = 0;
  const speaker: Speaker = {
    maxChunk, // default: one sentence per chunk
    duration: () => 10,
    prepare: (text) => prepared.push(text),
    play: (text, offset) =>
      new Promise((resolve) => {
        plays.push({ text, offset });
        position = offset;
        end = resolve;
      }),
    position: () => position,
    stop: vi.fn(() => {
      const e = end;
      end = null;
      e?.('stopped');
    }),
  };
  return {
    speaker,
    plays,
    prepared,
    /** Lets the current chunk play to its end. */
    finish: () => act(async () => {
      const e = end;
      end = null;
      e?.('ended');
      await new Promise((r) => setTimeout(r, 0));
    }),
    /** Pretends `seconds` of the current chunk have been spoken. */
    at: (seconds: number) => {
      position = seconds;
    },
  };
}

function setup(texts: Record<number, string | null>, visible: [number, number] = [1, 1], maxChunk = 6) {
  const fake = fakeSpeaker(maxChunk);
  const goTo = vi.fn();
  const onMessage = vi.fn();
  const doc = makeDoc(texts);
  const hook = renderHook(
    ({ first, last }) => useReadAloud({ doc, pageCount: Object.keys(texts).length, firstVisible: first, lastVisible: last, goTo, onMessage, getSpeaker: async () => fake.speaker }),
    { initialProps: { first: visible[0], last: visible[1] } },
  );
  return { ...fake, goTo, onMessage, ...hook };
}

describe('useReadAloud', () => {
  it('reads body text page after page, skips captions, turns pages and prepares the next sentence', async () => {
    const t = setup({ 1: 'Eins. Zwei.', 2: 'Drei.' });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    expect(t.plays[0]).toEqual({ text: 'Eins.', offset: 0 });
    expect(t.prepared).toContain('Zwei.');
    expect(t.result.current.progress).toMatchObject({ status: 'playing', page: 1, length: 20 });
    await t.finish();
    await t.finish();
    await waitFor(() => expect(t.plays.map((p) => p.text)).toEqual(['Eins.', 'Zwei.', 'Drei.']));
    expect(t.goTo).toHaveBeenCalledWith(2);
    await t.finish();
    await waitFor(() => expect(t.result.current.progress.status).toBe('idle'));
    expect(t.plays.some((p) => p.text.includes('Abb.'))).toBe(false);
  });

  it('pauses and resumes at the same spot', async () => {
    const t = setup({ 1: 'Eins. Zwei.' });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    t.at(4.5);
    act(() => t.result.current.pause());
    expect(t.result.current.progress).toMatchObject({ status: 'paused', position: 4.5 });
    act(() => t.result.current.resume());
    await waitFor(() => expect(t.plays).toHaveLength(2));
    expect(t.plays[1]).toEqual({ text: 'Eins.', offset: 4.5 });
  });

  it('±10 seconds and the seek bar move within the page, across sentences', async () => {
    const t = setup({ 1: 'Eins. Zwei. Drei.', 2: 'Vier.' });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    t.at(3);
    act(() => t.result.current.skip(10)); // 3 s → 13 s = sentence 2, 3 s in
    await waitFor(() => expect(t.plays.at(-1)).toEqual({ text: 'Zwei.', offset: 3 }));
    t.at(3);
    act(() => t.result.current.skip(-10)); // 13 s → 3 s = sentence 1
    await waitFor(() => expect(t.plays.at(-1)).toEqual({ text: 'Eins.', offset: 3 }));
    act(() => t.result.current.seek(25)); // seek bar
    await waitFor(() => expect(t.plays.at(-1)).toEqual({ text: 'Drei.', offset: 5 }));
    act(() => t.result.current.seek(31)); // past the end → next page
    await waitFor(() => expect(t.plays.at(-1)).toEqual({ text: 'Vier.', offset: 0 }));
  });

  it('seeking while paused only moves the spot to continue from', async () => {
    const t = setup({ 1: 'Eins. Zwei.' });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    act(() => t.result.current.pause());
    act(() => t.result.current.seek(12));
    expect(t.result.current.progress).toMatchObject({ status: 'paused', position: 12 });
    expect(t.plays).toHaveLength(1);
    act(() => t.result.current.resume());
    await waitFor(() => expect(t.plays.at(-1)).toEqual({ text: 'Zwei.', offset: 2 }));
  });

  it('turning by hand continues on the new page', async () => {
    const t = setup({ 1: 'Eins.', 2: 'Zwei.', 3: 'Drei.' });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    t.rerender({ first: 3, last: 3 });
    await waitFor(() => expect(t.plays.at(-1)).toEqual({ text: 'Drei.', offset: 0 }));
  });

  it('explains when the pages hold no text layer (scans)', async () => {
    const t = setup({ 1: null, 2: null, 3: null, 4: null });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.onMessage).toHaveBeenCalledWith(expect.stringContaining('keinen Text')));
    expect(t.result.current.progress.status).toBe('idle');
    expect(t.plays).toEqual([]);
  });

  it('stops on a second tap', async () => {
    const t = setup({ 1: 'Eins.', 2: 'Zwei.' });
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    act(() => t.result.current.toggle());
    expect(t.result.current.speaking).toBe(false);
    expect(t.speaker.stop).toHaveBeenCalled();
  });
});

describe('reading across the page break', () => {
  it('finishes a sentence and a hyphenated word from the next page – no cut, nothing read twice', async () => {
    const t = setup({ 1: 'Eins. Der Satz geht wei-', 2: 'ter auf Seite zwei. Neuer Satz.' }, [1, 1], 40);
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    await t.finish();
    await waitFor(() => expect(t.plays).toHaveLength(2));
    expect(t.plays[1]!.text).toBe('Der Satz geht weiter auf Seite zwei.');
    // While the last sentence of page 1 is spoken, page 2's first sentence is already queued.
    await waitFor(() => expect(t.prepared).toContain('Neuer Satz.'));
    await t.finish();
    await waitFor(() => expect(t.plays).toHaveLength(3));
    expect(t.plays.map((p) => p.text)).toEqual(['Eins.', 'Der Satz geht weiter auf Seite zwei.', 'Neuer Satz.']);
    expect(t.goTo).toHaveBeenCalledWith(2);
  });

  it('starting on a page reads it from its top', async () => {
    const t = setup({ 1: 'Der Satz geht wei-', 2: 'ter hier. Und weiter.' }, [2, 2], 12);
    act(() => t.result.current.toggle());
    await waitFor(() => expect(t.plays).toHaveLength(1));
    expect(t.plays[0]!.text).toBe('ter hier.');
  });
});
