import { useCallback, useState } from 'react';

export type TimeUnit = 'min' | 'h' | 'd' | 'y';

export interface StatsPrefs {
  /** Unit for all reading times in the statistics. */
  unit: TimeUnit;
  /** Daily reading goal in minutes (0 = no goal). */
  dailyGoalMin: number;
}

const KEY = 'liesl.stats';
export const DEFAULT_STATS_PREFS: StatsPrefs = { unit: 'h', dailyGoalMin: 20 };
export const GOAL_STEP_MIN = 5;
export const GOAL_MAX_MIN = 240;

export function loadStatsPrefs(): StatsPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULT_STATS_PREFS, ...(JSON.parse(raw) as Partial<StatsPrefs>) } : DEFAULT_STATS_PREFS;
  } catch {
    return DEFAULT_STATS_PREFS;
  }
}

/** Preferences of the statistics page (stored like all app preferences, part of the backup). */
export function useStatsPrefs() {
  const [prefs, setPrefs] = useState<StatsPrefs>(loadStatsPrefs);
  const update = useCallback((patch: Partial<StatsPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Preferences are optional.
      }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
