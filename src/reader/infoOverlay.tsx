import { useCallback, useState } from 'react';
import { formatDuration } from '../stats/stats';

export type InfoItem = 'pages' | 'percent' | 'bookTime';
export type InfoVertical = 'top' | 'bottom';
export type InfoHorizontal = 'left' | 'center' | 'right';

/** Reading information shown over the page while the toolbars are hidden (like a game HUD). */
export interface InfoPrefs {
  items: Record<InfoItem, boolean>;
  vertical: InfoVertical;
  horizontal: InfoHorizontal;
  /** 0.2–1 */
  opacity: number;
  /** Text size factor, 0.8–1.8. */
  size: number;
}

const KEY = 'folio.info';
export const DEFAULT_INFO_PREFS: InfoPrefs = {
  items: { pages: true, percent: false, bookTime: false },
  vertical: 'bottom',
  horizontal: 'center',
  opacity: 0.85,
  size: 1,
};

export function loadInfoPrefs(): InfoPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_INFO_PREFS;
    const stored = JSON.parse(raw) as Partial<InfoPrefs>;
    return { ...DEFAULT_INFO_PREFS, ...stored, items: { ...DEFAULT_INFO_PREFS.items, ...stored.items } };
  } catch {
    return DEFAULT_INFO_PREFS;
  }
}

/** Info display preferences – the same for all books. */
export function useInfoPrefs() {
  const [prefs, setPrefs] = useState<InfoPrefs>(loadInfoPrefs);
  const update = useCallback((patch: Partial<InfoPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch, items: { ...prev.items, ...patch.items } };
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

const POSITION: Record<InfoVertical, string> = { top: 'top-3', bottom: 'bottom-3' };
const ALIGN: Record<InfoHorizontal, string> = { left: 'left-3', center: 'left-1/2 -translate-x-1/2', right: 'right-3' };

interface InfoOverlayProps {
  prefs: InfoPrefs;
  page: number;
  lastPage: number;
  pageCount: number;
  progress: number;
  bookTimeMs: number;
}

export function InfoOverlay({ prefs, page, lastPage, pageCount, progress, bookTimeMs }: InfoOverlayProps) {
  const parts: Array<[InfoItem, string]> = [];
  if (prefs.items.pages) parts.push(['pages', `${lastPage > page ? `${page}–${lastPage}` : page} / ${pageCount}`]);
  if (prefs.items.percent) parts.push(['percent', `${Math.round(progress * 100)} %`]);
  if (prefs.items.bookTime) parts.push(['bookTime', formatDuration(bookTimeMs)]);
  if (parts.length === 0) return null;

  return (
    <div
      data-testid="info-overlay"
      className={`pointer-events-none absolute z-10 flex items-center rounded-full bg-black/55 text-white tabular-nums ${POSITION[prefs.vertical]} ${ALIGN[prefs.horizontal]}`}
      style={{
        opacity: prefs.opacity,
        fontSize: `${0.75 * prefs.size}rem`,
        padding: `${0.25 * prefs.size}rem ${0.75 * prefs.size}rem`,
        gap: `${0.6 * prefs.size}rem`,
      }}
    >
      {parts.map(([key, text], i) => (
        <span key={key} data-info={key} className="flex items-center whitespace-nowrap" style={{ gap: `${0.6 * prefs.size}rem` }}>
          {i > 0 && <span aria-hidden="true" className="opacity-50">·</span>}
          {text}
        </span>
      ))}
    </div>
  );
}
