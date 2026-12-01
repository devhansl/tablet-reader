import { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { Speaker } from '../tts/speakers';
import { readingText } from './readingText';

/** Longer utterances are cut off by some speech engines; sentences are grouped up to this length. */
const MAX_CHUNK = 240;
/** Pages without a text layer (scans) in a row before giving up. */
const MAX_EMPTY_PAGES = 3;
/** Rewinding this close to the page start goes to the previous page. */
const PREVIOUS_PAGE_WINDOW = 1.5;

/** Splits page text into speakable chunks at sentence ends. */
export function speechChunks(text: string, max = MAX_CHUNK, firstMax = max): string[] {
  const clean = text
    .replace(/(\w)-\s+(\p{Ll})/gu, '$1$2') // words hyphenated across lines
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…;:]+[.!?…;:]*["»«“”')\]]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let current = '';
  // The first chunk may be shorter (quick start); a sentence is only split if it is longer than max.
  const limit = () => (chunks.length === 0 ? firstMax : max);
  for (const sentence of sentences) {
    if (current && current.length + sentence.length > limit()) {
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

/** Where in a page's chunks a time (seconds from the page start) falls. */
export function locate(durations: readonly number[], seconds: number): { index: number; offset: number } {
  let rest = Math.max(0, seconds);
  for (let i = 0; i < durations.length; i++) {
    if (rest < durations[i]!) return { index: i, offset: rest };
    rest -= durations[i]!;
  }
  return { index: durations.length, offset: 0 };
}

export type ReadAloudStatus = 'idle' | 'loading' | 'playing' | 'paused';

export interface ReadAloudProgress {
  status: ReadAloudStatus;
  page: number;
  /** Seconds into the page. */
  position: number;
  /** Length of the page in seconds (estimated until spoken). */
  length: number;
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

interface Plan {
  page: number;
  chunks: string[];
}

const IDLE: ReadAloudProgress = { status: 'idle', page: 0, position: 0, length: 0 };

/**
 * Reads the book aloud – body text only, in reading order (no picture captions) – page
 * after page, turning pages as needed. Play/pause, ±seconds and seeking work within the
 * current page; turning by hand continues from the newly shown page.
 */
export function useReadAloud({ doc, pageCount, firstVisible, lastVisible, goTo, onMessage, getSpeaker }: ReadAloudOptions) {
  const [progress, setProgress] = useState<ReadAloudProgress>(IDLE);
  const status = useRef<ReadAloudStatus>('idle');
  const voice = useRef<Speaker | null>(null);
  const plan = useRef<Plan | null>(null);
  const index = useRef(0);
  /** Where a paused reading continues. */
  const pausedOffset = useRef(0);
  /** Increases with every start/stop/seek, so an older run does nothing. */
  const run = useRef(0);
  const latest = useRef({ lastVisible, goTo, onMessage, pageCount, getSpeaker });
  latest.current = { lastVisible, goTo, onMessage, pageCount, getSpeaker };

  const durations = () => (plan.current && voice.current ? plan.current.chunks.map((c) => voice.current!.duration(c)) : []);
  const pagePosition = () => {
    const d = durations();
    const before = d.slice(0, index.current).reduce((a, b) => a + b, 0);
    const within = status.current === 'playing' && voice.current ? voice.current.position() : pausedOffset.current;
    return before + within;
  };
  const report = useCallback(() => {
    if (status.current === 'idle' || !plan.current) return setProgress(IDLE);
    const d = durations();
    const length = d.reduce((a, b) => a + b, 0);
    setProgress({ status: status.current, page: plan.current.page, position: Math.min(length, pagePosition()), length });
    // durations/pagePosition read refs only
  }, []);
  const setStatus = useCallback(
    (next: ReadAloudStatus) => {
      status.current = next;
      report();
    },
    [report],
  );

  const stop = useCallback(() => {
    run.current++;
    voice.current?.stop();
    voice.current?.release();
    plan.current = null;
    setStatus('idle');
  }, [setStatus]);

  const load = useCallback(
    async (page: number): Promise<{ chunks: string[]; hasText: boolean }> => {
      const { text, hasText } = await readingText(doc, page).catch(() => ({ text: '', hasText: false }));
      return { chunks: speechChunks(text, voice.current?.maxChunk, voice.current?.firstChunk), hasText };
    },
    [doc],
  );

  /** Reads from chunk `from` (at `offset` seconds) of `page` onwards, page after page. */
  const play = useCallback(
    async (page: number, from: number, offset: number) => {
      const id = ++run.current;
      const speaker = voice.current!;
      let noText = 0;
      let chunks = plan.current?.page === page ? plan.current.chunks : null;
      for (;;) {
        if (!chunks) {
          if (page > latest.current.pageCount) return stop();
          // No plan while loading, so the page turn below is not taken for a turn by hand.
          plan.current = null;
          setStatus('loading');
          if (page > latest.current.lastVisible) latest.current.goTo(page);
          const next = await load(page);
          if (run.current !== id) return;
          if (!next.hasText && ++noText >= MAX_EMPTY_PAGES) {
            latest.current.onMessage('Vorlesen nicht möglich: Diese Seiten enthalten keinen Text (z. B. eingescannte Bilder ohne Texterkennung).');
            return stop();
          }
          if (next.hasText) noText = 0;
          chunks = next.chunks;
        }
        plan.current = { page, chunks };
        // Pages with only pictures and captions are skipped silently.
        for (let i = from; i < chunks.length; i++) {
          index.current = i;
          setStatus('playing');
          // Request this sentence first, then the next one: the worker handles them in order.
          const playing = speaker.play(chunks[i]!, i === from ? offset : 0);
          if (chunks[i + 1]) speaker.prepare(chunks[i + 1]!);
          const result = await playing;
          if (run.current !== id) return;
          if (result === 'failed') {
            latest.current.onMessage('Die Sprachausgabe ist ausgefallen.');
            return stop();
          }
          if (result === 'stopped') return;
        }
        // Next page: prepare its first sentence early.
        page++;
        from = 0;
        offset = 0;
        chunks = null;
        if (page <= latest.current.pageCount) {
          void load(page).then((n) => run.current === id && n.chunks[0] && speaker.prepare(n.chunks[0]));
        }
      }
    },
    [load, setStatus, stop],
  );

  const start = useCallback(
    async (page: number) => {
      const id = ++run.current;
      voice.current?.stop();
      plan.current = { page, chunks: [] };
      setStatus('loading');
      try {
        voice.current = await latest.current.getSpeaker();
      } catch {
        latest.current.onMessage('Die Sprachausgabe konnte nicht gestartet werden.');
        return stop();
      }
      if (run.current !== id) return;
      plan.current = null;
      void play(page, 0, 0);
    },
    [play, setStatus, stop],
  );

  const pause = useCallback(() => {
    if (status.current !== 'playing' || !voice.current) return;
    pausedOffset.current = voice.current.position();
    run.current++;
    voice.current.stop();
    setStatus('paused');
  }, [setStatus]);

  const resume = useCallback(() => {
    if (status.current !== 'paused' || !plan.current) return;
    void play(plan.current.page, index.current, pausedOffset.current);
  }, [play]);

  /** Jumps to a time (seconds from the page start) of the current page. */
  const seek = useCallback(
    (seconds: number) => {
      const p = plan.current;
      if (!p || !voice.current || status.current === 'idle' || status.current === 'loading') return;
      const target = locate(durations(), seconds);
      if (target.index >= p.chunks.length) {
        // Past the end: continue with the next page.
        plan.current = null;
        void play(p.page + 1, 0, 0);
        return;
      }
      if (status.current === 'paused') {
        index.current = target.index;
        pausedOffset.current = target.offset;
        report();
        return;
      }
      run.current++;
      voice.current.stop();
      void play(p.page, target.index, target.offset);
    },
    [play, report],
  );

  const skip = useCallback(
    (delta: number) => {
      const p = plan.current;
      if (!p) return;
      const now = pagePosition();
      if (delta < 0 && now < PREVIOUS_PAGE_WINDOW && p.page > 1 && status.current === 'playing') {
        run.current++;
        voice.current?.stop();
        plan.current = null;
        void play(p.page - 1, 0, 0);
        latest.current.goTo(p.page - 1);
        return;
      }
      seek(now + delta);
    },
    [play, seek],
  );

  // Progress while speaking.
  useEffect(() => {
    if (progress.status !== 'playing') return;
    const timer = window.setInterval(report, 250);
    return () => window.clearInterval(timer);
  }, [progress.status, report]);

  // Turning by hand: continue from the newly shown page.
  useEffect(() => {
    const p = plan.current;
    if (status.current === 'idle' || !p || (p.page >= firstVisible && p.page <= lastVisible)) return;
    if (status.current === 'paused') {
      plan.current = null;
      void load(firstVisible).then((n) => {
        plan.current = { page: firstVisible, chunks: n.chunks };
        index.current = 0;
        pausedOffset.current = 0;
        report();
      });
      return;
    }
    run.current++;
    voice.current?.stop();
    plan.current = null;
    void play(firstVisible, 0, 0);
    // Only page changes matter here.
  }, [firstVisible]);

  useEffect(() => stop, [stop]);

  const active = progress.status !== 'idle';
  const toggle = useCallback(() => {
    if (status.current === 'idle') void start(firstVisible);
    else stop();
  }, [start, stop, firstVisible]);

  return { progress, speaking: active, toggle, stop, pause, resume, seek, skip };
}
