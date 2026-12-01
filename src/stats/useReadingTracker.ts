import { useEffect, useRef } from 'react';
import { recordReading } from './readingRepository';

const TICK_MS = 5_000;
const FLUSH_MS = 30_000;
/** Without any interaction for this long, time no longer counts as reading. */
export const IDLE_MS = 3 * 60_000;

/**
 * Measures active reading time (app visible and user not idle) and the
 * distinct pages viewed, persisting both periodically.
 */
export function useReadingTracker(bookId: string, visiblePages: readonly number[]): void {
  const lastActivity = useRef(Date.now());
  const lastTick = useRef(Date.now());
  const pendingMs = useRef(0);
  const pendingPages = useRef(0);
  const seen = useRef(new Set<number>());

  const pagesKey = visiblePages.join(',');
  useEffect(() => {
    lastActivity.current = Date.now();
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
      const elapsed = Math.min(now - lastTick.current, TICK_MS * 2);
      lastTick.current = now;
      if (document.visibilityState === 'visible' && now - lastActivity.current < IDLE_MS) pendingMs.current += elapsed;
    };
    const markActive = () => {
      lastActivity.current = Date.now();
    };
    const onVisibility = () => {
      tick();
      if (document.visibilityState === 'hidden') flush();
      else lastTick.current = Date.now();
    };

    lastTick.current = Date.now();
    const tickTimer = window.setInterval(tick, TICK_MS);
    const flushTimer = window.setInterval(flush, FLUSH_MS);
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of events) window.addEventListener(e, markActive, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);

    return () => {
      window.clearInterval(tickTimer);
      window.clearInterval(flushTimer);
      for (const e of events) window.removeEventListener(e, markActive);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      tick();
      flush();
    };
  }, [bookId]);
}
