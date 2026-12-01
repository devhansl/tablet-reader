import { buildGroups, groupIndexOf } from './layout';

/** Horizontal room reserved on each side for page stack and cover board. */
export const BOOK_SIDE_MARGIN = 40;
export const BOOK_VERTICAL_MARGIN = 44;

export interface BookSize {
  pageWidth: number;
  pageHeight: number;
  /** One page at a time (narrow viewports), otherwise an open double spread. */
  portrait: boolean;
}

/**
 * Two pages side by side when that is reasonably large, otherwise a single
 * page (e.g. tablet in portrait orientation).
 */
export function computeBookSize(width: number, height: number, aspect: number): BookSize {
  const availW = Math.max(0, width - BOOK_SIDE_MARGIN * 2);
  const availH = Math.max(0, height - BOOK_VERTICAL_MARGIN * 2);
  const twoUp = Math.min(availW / 2, availH * aspect);
  const oneUp = Math.min(availW, availH * aspect);
  const portrait = oneUp > twoUp * 1.35;
  const pageWidth = Math.floor(portrait ? oneUp : twoUp);
  return { pageWidth, pageHeight: Math.floor(pageWidth / aspect), portrait };
}

/** Pages visible for a page-flip index (0-based). Returns 1-based page numbers. */
export function visiblePages(index: number, pageCount: number, portrait: boolean): { first: number; last: number } {
  const page = Math.min(pageCount, Math.max(1, index + 1));
  if (portrait) return { first: page, last: page };
  const groups = buildGroups(pageCount, 'double', { coverSingle: true, multiCount: 4 });
  const group = groups[groupIndexOf(groups, page)] ?? [page];
  return { first: group[0] ?? page, last: group[group.length - 1] ?? page };
}

/** Maximum stack thickness in px – grows slowly with the page count. */
export function maxStackWidth(pageCount: number): number {
  return Math.round(Math.min(24, Math.max(4, 3 + Math.log2(Math.max(1, pageCount)) * 2.2)));
}

/** Thickness of the read (left) and unread (right) page stacks. */
export function stackWidths(first: number, last: number, pageCount: number): { left: number; right: number } {
  if (pageCount <= 1) return { left: 0, right: 0 };
  const max = maxStackWidth(pageCount);
  const read = (first - 1) / (pageCount - 1);
  const unread = (pageCount - last) / (pageCount - 1);
  return { left: max * read, right: max * unread };
}

export type BookState = 'closed-front' | 'closed-back' | 'open';

export function bookState(first: number, last: number, pageCount: number, portrait: boolean): BookState {
  if (portrait) return 'open';
  if (first === 1 && last === 1) return 'closed-front';
  if (first === last && last === pageCount) return 'closed-back';
  return 'open';
}

/** Horizontal extent of the paper currently visible, in container coordinates. */
export function visibleSpan(
  bounds: { left: number; width: number; pageWidth: number },
  state: BookState,
  portrait: boolean,
): { left: number; right: number } {
  if (portrait || state === 'closed-front') return { left: bounds.left + bounds.pageWidth, right: bounds.left + bounds.pageWidth * 2 };
  if (state === 'closed-back') return { left: bounds.left, right: bounds.left + bounds.pageWidth };
  return { left: bounds.left, right: bounds.left + bounds.width };
}
