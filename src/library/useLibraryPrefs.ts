import { useCallback, useState } from 'react';
import type { Shelf, SortDirection, SortKey, StatusFilter } from './query';

export type LibraryView = 'grid' | 'list';

export interface LibraryPrefs {
  view: LibraryView;
  shelf: Shelf;
  status: StatusFilter;
  sort: SortKey;
  direction: SortDirection;
}

const KEY = 'liesl.library';
const DEFAULTS: LibraryPrefs = { view: 'grid', shelf: 'all', status: 'all', sort: 'lastOpenedAt', direction: 'desc' };

function load(): LibraryPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<LibraryPrefs>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

/** View, filter and sort choices survive reloads (search does not). */
export function useLibraryPrefs() {
  const [prefs, setPrefs] = useState<LibraryPrefs>(load);
  const update = useCallback((patch: Partial<LibraryPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // ignore – preferences are non-critical
      }
      return next;
    });
  }, []);
  return [prefs, update] as const;
}
