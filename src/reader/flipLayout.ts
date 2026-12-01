import { buildGroups, groupIndexOf } from './layout';

/** Margin around the double pages. */
export const FLIP_MARGIN = 20;

export interface FlipSize {
  pageWidth: number;
  pageHeight: number;
}

/** Size of one page when two pages are shown side by side (also in portrait). */
export function computeFlipSize(width: number, height: number, aspect: number, margin = FLIP_MARGIN): FlipSize {
  const availW = Math.max(0, width - margin * 2);
  const availH = Math.max(0, height - margin * 2);
  const pageWidth = Math.floor(Math.max(0, Math.min(availW / 2, availH * aspect)));
  return { pageWidth, pageHeight: Math.floor(pageWidth / aspect) };
}

/** Which side of the spine a page (0-based flip index) lies on. */
export function pageSide(index: number, coverSingle: boolean): 'left' | 'right' {
  return (index % 2 === 0) === coverSingle ? 'right' : 'left';
}

/** Pages visible for a page-flip index (0-based). Returns 1-based page numbers. */
export function visiblePages(index: number, pageCount: number, coverSingle = true): { first: number; last: number } {
  const page = Math.min(pageCount, Math.max(1, index + 1));
  const groups = buildGroups(pageCount, 'double', { coverSingle, multiCount: 4 });
  const group = groups[groupIndexOf(groups, page)] ?? [page];
  return { first: group[0] ?? page, last: group[group.length - 1] ?? page };
}

/**
 * Horizontal shift (in page widths) that centres a page standing alone – the
 * single title page sits right of the spine, a single last page left of it.
 */
export function singlePageShift(first: number, last: number, coverSingle: boolean): number {
  if (first !== last) return 0;
  return pageSide(first - 1, coverSingle) === 'right' ? -0.5 : 0.5;
}
