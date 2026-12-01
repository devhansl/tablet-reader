import { useEffect, useRef, useState } from 'react';
import { recordReading } from './readingRepository';

const TICK_MS = 5_000;
const FLUSH_MS = 30_000;

/**
 * Measures reading time – counted whenever the book is open and the app is in
 * the foreground (touching is not required) – and the distinct pages viewed,
 * persisting both periodically. Returns the reading time of this session.
 */
export function useReadingTracker(bookId: string, visiblePages: readonly number[]): number {
  const lastTick = useRef(Date.now());
  const pendingMs = useRef(0);
  const pendingPages = useRef(0);
  const seen = useRef(new Set<number>());
  const [sessionMs, setSessionMs] = useState(0);

  const pagesKey = visiblePages.join(',');
  useEffect(() => {
    for (const page of visiblePages) {
      if (!seen.current.has(page)) {
        seen.current.add(page);
        pendingPages.current++;
      }
    }
    // visiblePages is represented by pagesKey
  }, [pagesKey]);

  useEffect(() => {
    const flush = () => {
      const ms = pendingMs.current;
      const pages = pendingPages.current;
      pendingMs.current = 0;
      pendingPages.current = 0;
      if (ms > 0 || pages > 0) void recordReading(bookId, ms, pages);
    };
    const tick = () => {
      const now = Date.now();
      // Capped, so a suspended tab (timers frozen) never adds a long gap at once.
      const elapsed = Math.min(now - lastTick.current, TICK_MS * 2);
      lastTick.current = now;
      if (document.visibilityState === 'visible' && elapsed > 0) {
        pendingMs.current += elapsed;
        setSessionMs((ms) => ms + elapsed);
      }
    };
    const onVisibility = () => {
      tick();
      if (document.visibilityState === 'hidden') flush();
      else lastTick.current = Date.now();
    };

    lastTick.current = Date.now();
    const tickTimer = window.setInterval(tick, TICK_MS);
    const flushTimer = window.setInterval(flush, FLUSH_MS);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(tickTimer);
      window.clearInterval(flushTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      tick();
      flush();
    };
  }, [bookId]);

  return sessionMs;
}
