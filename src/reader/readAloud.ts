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

const SENTENCE_END = /[.!?…]["»«“”')\]]*$/;
/** A sentence ending with a word cut at the end of a page is completed from the next one. */
const MAX_CARRY = 600;

/** The page text stops in the middle of a sentence. */
export function continuesOnNextPage(text: string): boolean {
  const t = text.trim();
  return t.length > 0 && !SENTENCE_END.test(t);
}

/** Length of the next page's text up to the end of its first sentence (0 if there is none soon). */
export function leadingSentence(text: string): number {
  const match = /[.!?…]["»«“”')\]]*(?=\s|$)/.exec(text.slice(0, MAX_CARRY));
  return match ? match.index + match[0].length : 0;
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
  /** Characters at the start of the next page already read with this page (end of a sentence). */
  carry: number;
}

interface PageChunks {
  chunks: string[];
  hasText: boolean;
  carry: number;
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
    plan.current = null;
    setStatus('idle');
  }, [setStatus]);

  /** Page texts, fetched once per page (the next page is fetched ahead). */
  const texts = useRef(new Map<number, Promise<{ text: string; hasText: boolean }>>());
  useEffect(() => texts.current.clear(), [doc]);
  const pageText = useCallback(
    (page: number) => {
      let entry = texts.current.get(page);
      if (!entry) {
        entry = readingText(doc, page).catch(() => ({ text: '', hasText: false }));
        texts.current.set(page, entry);
        if (texts.current.size > 6) texts.current.delete(texts.current.keys().next().value!);
      }
      return entry;
    },
    [doc],
  );

  /**
   * A page's chunks. `skip` characters at the start were already read with the previous page;
   * a sentence running onto the next page is completed here, so it is never cut at the page break.
   */
  const load = useCallback(
    async (page: number, skip = 0): Promise<PageChunks> => {
      const { text: full, hasText } = await pageText(page);
      let text = full.slice(skip).trimStart();
      let carry = 0;
      if (page < latest.current.pageCount && continuesOnNextPage(text)) {
        const next = (await pageText(page + 1)).text;
        carry = leadingSentence(next);
        // A word hyphenated across the page break is joined by speechChunks.
        if (carry > 0) text = `${text} ${next.slice(0, carry)}`;
      }
      return { chunks: speechChunks(text, voice.current?.maxChunk), hasText, carry };
    },
    [pageText],
  );

  /** Reads from chunk `from` (at `offset` seconds) of `page` onwards, page after page. */
  const play = useCallback(
    async (page: number, from: number, offset: number, skip = 0) => {
      const id = ++run.current;
      const speaker = voice.current!;
      let noText = 0;
      let current: PageChunks | null = plan.current?.page === page ? { chunks: plan.current.chunks, hasText: true, carry: plan.current.carry } : null;
      let upcoming: Promise<PageChunks> | null = null;
      for (;;) {
        if (!current) {
          if (page > latest.current.pageCount) return stop();
          // No plan while loading, so the page turn below is not taken for a turn by hand.
          plan.current = null;
          setStatus('loading');
          if (page > latest.current.lastVisible) latest.current.goTo(page);
          current = await (upcoming ?? load(page, skip));
          if (run.current !== id) return;
          if (!current.hasText && ++noText >= MAX_EMPTY_PAGES) {
            latest.current.onMessage('Vorlesen nicht möglich: Diese Seiten enthalten keinen Text (z. B. eingescannte Bilder ohne Texterkennung).');
            return stop();
          }
          if (current.hasText) noText = 0;
        }
        const chunks: string[] = current.chunks;
        const carry: number = current.carry;
        plan.current = { page, chunks, carry };
        // The next page is prepared while this one is read: no pause at the page break.
        upcoming = page < latest.current.pageCount ? load(page + 1, carry) : null;
        // Pages with only pictures and captions are skipped silently.
        for (let i = from; i < chunks.length; i++) {
          index.current = i;
          setStatus('playing');
          const playing = speaker.play(chunks[i]!, i === from ? offset : 0);
          if (chunks[i + 1]) speaker.prepare(chunks[i + 1]!);
          else if (upcoming) void upcoming.then((n) => run.current === id && index.current === i && n.chunks[0] && speaker.prepare(n.chunks[0]));
          const result = await playing;
          if (run.current !== id) return;
          if (result === 'failed') {
            latest.current.onMessage('Die Sprachausgabe ist ausgefallen.');
            return stop();
          }
          if (result === 'stopped') return;
        }
        page++;
        from = 0;
        offset = 0;
        current = null;
      }
    },
    [load, setStatus, stop],
  );

  const start = useCallback(
    async (page: number) => {
      const id = ++run.current;
      voice.current?.stop();
      plan.current = { page, chunks: [], carry: 0 };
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
        void play(p.page + 1, 0, 0, p.carry);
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
        plan.current = { page: firstVisible, chunks: n.chunks, carry: n.carry };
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
