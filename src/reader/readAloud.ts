import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { Speaker } from '../tts/speakers';
import { readingText } from './readingText';

/** Longer utterances are cut off by some speech engines; sentences are grouped up to this length. */
const MAX_CHUNK = 240;
/** Pages without a text layer (scans) in a row before giving up. */
const MAX_EMPTY_PAGES = 3;

/** Splits page text into speakable chunks at sentence ends. */
export function speechChunks(text: string, max = MAX_CHUNK): string[] {
  const clean = text
    .replace(/(\w)-\s+(\p{Ll})/gu, '$1$2') // words hyphenated across lines
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…;:]+[.!?…;:]*["»«“”')\]]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > max) {
      chunks.push(current.trim());
      current = '';
    }
    // A single overlong sentence is split at commas or spaces.
    let rest = sentence;
    while (rest.length > max) {
      const cut = Math.max(rest.lastIndexOf(', ', max), rest.lastIndexOf(' ', max));
      const at = cut > max / 3 ? cut + 1 : max;
      chunks.push(rest.slice(0, at).trim());
      rest = rest.slice(at);
    }
    current += rest;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

interface ReadAloudOptions {
  doc: PDFDocumentProxy;
  pageCount: number;
  /** Pages currently on screen. */
  firstVisible: number;
  lastVisible: number;
  /** Turn to a page that is not on screen yet. */
  goTo: (page: number) => void;
  onMessage: (text: string) => void;
  /** Voice to use for a reading run (chosen when reading starts). */
  getSpeaker: () => Promise<Speaker>;
}

/**
 * Reads the book aloud – body text only, in reading order (no picture captions).
 * Continues page after page, turning pages as needed; turning by hand makes it
 * continue from the newly shown page. The next chunk is prepared while one is spoken.
 */
export function useReadAloud({ doc, pageCount, firstVisible, lastVisible, goTo, onMessage, getSpeaker }: ReadAloudOptions) {
  const [speaking, setSpeaking] = useState(false);
  const readingPage = useRef<number | null>(null);
  const speaker = useRef<Speaker | null>(null);
  /** Increases with every start/stop, so callbacks of an older run do nothing. */
  const run = useRef(0);
  const latest = useRef({ lastVisible, goTo, onMessage, pageCount, getSpeaker });
  latest.current = { lastVisible, goTo, onMessage, pageCount, getSpeaker };

  const stop = useCallback(() => {
    run.current++;
    readingPage.current = null;
    setSpeaking(false);
    speaker.current?.cancel();
  }, []);

  const pageChunks = useCallback(
    async (page: number) => {
      const { text, hasText } = await readingText(doc, page).catch(() => ({ text: '', hasText: false }));
      return { chunks: speechChunks(text, speaker.current?.maxChunk), hasText };
    },
    [doc],
  );

  const readFrom = useCallback(
    async (start: number) => {
      const id = ++run.current;
      speaker.current?.cancel();
      setSpeaking(true);
      readingPage.current = start;
      let voice: Speaker;
      try {
        voice = await latest.current.getSpeaker();
      } catch {
        latest.current.onMessage('Die Sprachausgabe konnte nicht gestartet werden.');
        stop();
        return;
      }
      if (run.current !== id) return;
      speaker.current = voice;

      let page = start;
      let noText = 0;
      let upcoming = pageChunks(page); // after speaker.current is set: chunk size depends on the voice
      while (run.current === id && page <= latest.current.pageCount) {
        readingPage.current = page;
        if (page > latest.current.lastVisible) latest.current.goTo(page);
        const { chunks, hasText } = await upcoming;
        if (run.current !== id) return;
        // Already fetch the next page's text while this one is spoken.
        upcoming = page < latest.current.pageCount ? pageChunks(page + 1) : Promise.resolve({ chunks: [], hasText: true });
        if (!hasText) {
          if (++noText >= MAX_EMPTY_PAGES) {
            latest.current.onMessage('Vorlesen nicht möglich: Diese Seiten enthalten keinen Text (z. B. eingescannte Bilder ohne Texterkennung).');
            stop();
            return;
          }
        } else {
          noText = 0;
          // Pages with only pictures and captions are skipped silently.
          for (let i = 0; i < chunks.length; i++) {
            const next = chunks[i + 1];
            if (next) voice.prepare?.(next);
            else void upcoming.then((n) => run.current === id && n.chunks[0] && voice.prepare?.(n.chunks[0]));
            const finished = await voice.speak(chunks[i]!);
            if (run.current !== id) return;
            if (!finished) {
              latest.current.onMessage('Die Sprachausgabe wurde vom System beendet.');
              stop();
              return;
            }
          }
        }
        page++;
      }
      if (run.current === id) stop();
    },
    [pageChunks, stop],
  );

  // Turning by hand while reading: continue from the newly shown page.
  useEffect(() => {
    const current = readingPage.current;
    if (!speaking || current === null) return;
    if (current < firstVisible || current > lastVisible) void readFrom(firstVisible);
    // Only page changes matter here.
  }, [firstVisible]);

  useEffect(() => stop, [stop]);

  const toggle = useCallback(() => {
    if (speaking) stop();
    else void readFrom(firstVisible);
  }, [speaking, stop, readFrom, firstVisible]);

  return { speaking, toggle, stop };
}
