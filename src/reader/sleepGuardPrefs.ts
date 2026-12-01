import { useCallback, useState } from 'react';

/** Minutes without a touch before "Noch da?" appears while "Display immer an" is on; 0 = never ask. */
export const SLEEP_MINUTES_DEFAULT = 10;
export const SLEEP_MINUTES_STEP = 5;
export const SLEEP_MINUTES_MAX = 120;
const KEY = 'liesl.sleepGuard';

export function loadSleepMinutes(): number {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return SLEEP_MINUTES_DEFAULT;
    const minutes = Number(JSON.parse(raw).minutes);
    return Number.isFinite(minutes) && minutes >= 0 ? Math.min(SLEEP_MINUTES_MAX, minutes) : SLEEP_MINUTES_DEFAULT;
  } catch {
    return SLEEP_MINUTES_DEFAULT;
  }
}

/** The falling-asleep protection's waiting time – the same for all books. */
export function useSleepMinutes() {
  const [minutes, setMinutes] = useState(loadSleepMinutes);
  const update = useCallback((next: number) => {
    const value = Math.max(0, Math.min(SLEEP_MINUTES_MAX, Math.round(next)));
    setMinutes(value);
    try {
      localStorage.setItem(KEY, JSON.stringify({ minutes: value }));
    } catch {
      // Preferences are optional.
    }
  }, []);
  return [minutes, update] as const;
}
