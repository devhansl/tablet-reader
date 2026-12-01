import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { pageText } from './docNavigation';

/** Longer utterances are cut off by some speech engines; sentences are grouped up to this length. */
const MAX_CHUNK = 240;
/** Pages without text (pictures, blank pages) skipped before giving up. */
const MAX_EMPTY_PAGES = 3;

/** Splits page text into speakable chunks at sentence ends. */
export function speechChunks(text: string): string[] {
  const clean = text
    .replace(/(\w)-\s+(\p{Ll})/gu, '$1$2') // words hyphenated across lines
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…;:]+[.!?…;:]*["»«“”')\]]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > MAX_CHUNK) {
      chunks.push(current.trim());
      current = '';
    }
    // A single overlong sentence is split at commas or spaces.
    let rest = sentence;
    while (rest.length > MAX_CHUNK) {
      const cut = Math.max(rest.lastIndexOf(', ', MAX_CHUNK), rest.lastIndexOf(' ', MAX_CHUNK));
      const at = cut > MAX_CHUNK / 3 ? cut + 1 : MAX_CHUNK;
      chunks.push(rest.slice(0, at).trim());
      rest = rest.slice(at);
    }
    current += rest;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export function readAloudSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

function germanVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'de-DE' && v.localService) ?? voices.find((v) => v.lang.startsWith('de'));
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
}

/**
 * Reads the book aloud with the device's speech output (works offline with an
 * installed voice). Continues page after page, turning pages as needed; turning
 * by hand makes it continue from the newly shown page.
 */
export function useReadAloud({ doc, pageCount, firstVisible, lastVisible, goTo, onMessage }: ReadAloudOptions) {
  const [speaking, setSpeaking] = useState(false);
  const readingPage = useRef<number | null>(null);
  /** Increases with every start/stop, so callbacks of an older run do nothing. */
  const run = useRef(0);
  const latest = useRef({ lastVisible, goTo, onMessage, pageCount });
  latest.current = { lastVisible, goTo, onMessage, pageCount };

  const stop = useCallback(() => {
    run.current++;
    readingPage.current = null;
    setSpeaking(false);
    if (readAloudSupported()) window.speechSynthesis.cancel();
  }, []);

  const readFrom = useCallback(
    async (start: number) => {
      if (!readAloudSupported()) return;
      const id = ++run.current;
      window.speechSynthesis.cancel();
      setSpeaking(true);
      let page = start;
      let empty = 0;
      while (run.current === id && page <= latest.current.pageCount) {
        readingPage.current = page;
        if (page > latest.current.lastVisible) latest.current.goTo(page);
        const chunks = speechChunks(await pageText(doc, page).catch(() => ''));
        if (run.current !== id) return;
        if (chunks.length === 0) {
          if (++empty > MAX_EMPTY_PAGES) {
            latest.current.onMessage('Vorlesen nicht möglich: Diese Seiten enthalten keinen Text (z. B. eingescannte Bilder).');
            stop();
            return;
          }
        } else {
          empty = 0;
          for (const chunk of chunks) {
            const finished = await speak(chunk);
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
    [doc, stop],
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

  return { supported: readAloudSupported(), speaking, toggle, stop };
}

/** Speaks one chunk; resolves true when it was spoken to the end. */
function speak(text: string): Promise<boolean> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'de-DE';
    const voice = germanVoice();
    if (voice) utterance.voice = voice;
    utterance.onend = () => resolve(true);
    utterance.onerror = (e) => resolve(e.error === 'interrupted' || e.error === 'canceled');
    window.speechSynthesis.speak(utterance);
  });
}
