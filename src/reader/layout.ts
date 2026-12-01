import type { FlipSpeed, PageOffset, ReaderMode, ReaderSettings } from '../db/types';

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  mode: 'single',
  coverSingle: true,
  multiCount: 4,
  pageTheme: 'original',
  flipSpeed: 'normal',
  autoHideUi: true,
  pageTransition: 'flip',
  sepiaStrength: 0.4,
  nightBrightness: 0.9,
  pageFit: false,
  pageZoom: 1,
  pageOffsetX: 0,
  pageOffsetY: 0,
  pageAlign: 'all',
  pageOffsets: {},
};

export const PAGE_ZOOM_MIN = 1;
export const PAGE_ZOOM_MAX = 3;
export const PAGE_ZOOM_STEP = 0.05;
/**
 * Section of one page: its own adjustment if set, otherwise automatic centring
 * (resolved later from the detected content) or the section for all pages.
 */
export interface ResolvedOffset extends PageOffset {
  /** Centre the detected content (offset computed when rendering). */
  auto: boolean;
  /** Zoom this page so its content fills it (removes margins automatically). */
  fit: boolean;
}

export function resolvePageOffset(
  settings: Pick<ReaderSettings, 'pageAlign' | 'pageOffsets' | 'pageOffsetX' | 'pageOffsetY'> & { pageFit?: boolean },
  page: number,
): ResolvedOffset {
  const fit = settings.pageFit ?? false;
  const own = settings.pageOffsets[String(page)];
  if (own) return { ...own, auto: false, fit };
  // Fitting always centres the content; otherwise the chosen alignment decides.
  if (fit || settings.pageAlign === 'auto') return { x: 0, y: 0, auto: true, fit };
  return { x: settings.pageOffsetX, y: settings.pageOffsetY, auto: false, fit };
}

/** Arrow-button step for the page section (20 steps from edge to edge). */
export const PAGE_OFFSET_STEP = 0.1;

/**
 * Left/top position (CSS px) of the zoomed page content inside a page box of size `size`.
 * offset -1 shows the left/top edge, 0 the centre, 1 the right/bottom edge.
 */
export function contentShift(size: number, zoom: number, offset: number): number {
  return -((size * zoom - size) / 2) * (1 + clamp(offset, -1, 1));
}

export const FLIP_DURATION: Record<FlipSpeed, number> = { fast: 450, normal: 750, slow: 1100 };

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;
export const SCROLL_MIN_ZOOM = 0.5;
export const SCROLL_MAX_ZOOM = 4;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Complete settings for a book: stored values win, missing options get defaults.
 * Without a stored mode, landscape opens double pages, portrait a single page.
 * The former realistic book mode ('book') continues as double pages.
 */
export function resolveSettings(stored: Partial<ReaderSettings> | undefined, landscape: boolean): ReaderSettings {
  const merged = { ...DEFAULT_READER_SETTINGS, mode: landscape ? 'double' : 'single', ...stored } as ReaderSettings;
  if ((merged.mode as string) === 'book') merged.mode = 'double';
  return merged;
}

/** Double pages with the page-turn animation (otherwise they slide). */
export function usesFlip(settings: Pick<ReaderSettings, 'mode' | 'pageTransition'>): boolean {
  return settings.mode === 'double' && settings.pageTransition === 'flip';
}

/** The view itself owns the reading position (continuous scrolling, page-turn view). */
export function isSelfPaging(settings: Pick<ReaderSettings, 'mode' | 'pageTransition'>): boolean {
  return settings.mode === 'scroll' || usesFlip(settings);
}

/**
 * Splits the document into "screens" (groups of pages shown together)
 * for the paginated modes.
 */
export function buildGroups(pageCount: number, mode: ReaderMode, settings: Pick<ReaderSettings, 'coverSingle' | 'multiCount'>): number[][] {
  const groups: number[][] = [];
  if (pageCount <= 0) return groups;
  let size = 1;
  let page = 1;
  if (mode === 'double') {
    size = 2;
    if (settings.coverSingle) {
      groups.push([1]);
      page = 2;
    }
  } else if (mode === 'multi') {
    size = settings.multiCount;
  }
  for (; page <= pageCount; page += size) {
    const group: number[] = [];
    for (let p = page; p < page + size && p <= pageCount; p++) group.push(p);
    groups.push(group);
  }
  return groups;
}

/** Index of the group containing `page` (clamped to the document). */
export function groupIndexOf(groups: readonly number[][], page: number): number {
  let lo = 0;
  let hi = groups.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((groups[mid]?.[0] ?? Infinity) <= page) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

export interface GridFit {
  cols: number;
  rows: number;
  pageWidth: number;
  pageHeight: number;
}

/**
 * Finds the column count that shows `count` pages of the given aspect
 * (width / height) as large as possible inside the available area.
 */
export function fitGrid(width: number, height: number, aspect: number, count: number, gap: number, fixedCols?: number): GridFit {
  let best: GridFit = { cols: 1, rows: 1, pageWidth: 0, pageHeight: 0 };
  const candidates = fixedCols ? [fixedCols] : Array.from({ length: Math.max(1, count) }, (_, i) => i + 1);
  for (const cols of candidates) {
    const rows = Math.ceil(count / cols);
    const cellW = (width - gap * (cols - 1)) / cols;
    const cellH = (height - gap * (rows - 1)) / rows;
    const pageWidth = Math.max(0, Math.min(cellW, cellH * aspect));
    if (pageWidth > best.pageWidth) best = { cols, rows, pageWidth, pageHeight: pageWidth / aspect };
  }
  return best;
}

/** Canvas pixel budget per page so that a whole screen stays within memory limits. */
export const SCREEN_PIXEL_BUDGET = 24_000_000;
export const MAX_CANVAS_PIXELS = 16_000_000;

export function renderScaleFor(cssWidth: number, cssHeight: number, desired: number, pagesOnScreen: number): number {
  const budget = Math.min(MAX_CANVAS_PIXELS, SCREEN_PIXEL_BUDGET / Math.max(1, pagesOnScreen));
  const area = cssWidth * cssHeight;
  if (area <= 0) return desired;
  return Math.max(0.25, Math.min(desired, Math.sqrt(budget / area)));
}

export function progressFor(lastVisiblePage: number, pageCount: number): number {
  return pageCount > 0 ? clamp(lastVisiblePage / pageCount, 0, 1) : 0;
}
