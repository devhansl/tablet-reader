import { useCallback, useEffect, useRef, useState } from 'react';

/** Default: without any touch for this long while "Display immer an" is on, ask whether the reader is still there. */
export const SLEEP_IDLE_MS = 10 * 60_000;
/** Time to answer before "Display immer an" switches itself off. */
export const SLEEP_ANSWER_MS = 30_000;

/**
 * Falling-asleep protection for "Display immer an": after a long time without
 * input, a question appears; unanswered, `onTimeout` switches the wake lock off
 * so the system's display timeout takes over again.
 */
export function useSleepGuard(active: boolean, onTimeout: () => void, idleMs = SLEEP_IDLE_MS) {
  const [askingSince, setAskingSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const lastInput = useRef(Date.now());
  const askingRef = useRef<number | null>(null);
  const ask = useCallback((since: number | null) => {
    askingRef.current = since;
    setAskingSince(since);
  }, []);
  const timeoutRef = useRef(onTimeout);
  timeoutRef.current = onTimeout;

  const confirm = useCallback(() => {
    lastInput.current = Date.now();
    ask(null);
  }, [ask]);

  useEffect(() => {
    if (!active) {
      ask(null);
      return;
    }
    lastInput.current = Date.now();
    const onInput = () => {
      lastInput.current = Date.now();
      ask(null);
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of events) window.addEventListener(e, onInput, { passive: true, capture: true });
    const timer = window.setInterval(() => {
      const t = Date.now();
      const since = askingRef.current;
      if (since !== null) setNow(t);
      if (since === null) {
        if (t - lastInput.current >= idleMs) {
          setNow(t);
          ask(t);
        }
      } else if (t - since >= SLEEP_ANSWER_MS) {
        lastInput.current = t;
        ask(null);
        timeoutRef.current();
      }
    }, 1_000);
    return () => {
      for (const e of events) window.removeEventListener(e, onInput, { capture: true });
      window.clearInterval(timer);
    };
  }, [active, ask, idleMs]);

  const secondsLeft = askingSince === null ? 0 : Math.max(0, Math.ceil((SLEEP_ANSWER_MS - (now - askingSince)) / 1000));
  return { asking: askingSince !== null, secondsLeft, confirm };
}
