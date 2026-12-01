import { buildGroups, groupIndexOf } from './layout';

/** Room reserved around the realistic book for cover board, page stacks and shadow. */
export const BOOK_SIDE_MARGIN = 52;
export const BOOK_VERTICAL_MARGIN = 52;
/** The plain double-page flip mode only needs a small margin. */
export const PLAIN_MARGIN = 20;

export interface BookSize {
  pageWidth: number;
  pageHeight: number;
  /** One page at a time (narrow viewports), otherwise an open double spread. */
  portrait: boolean;
}

export interface BookSizeOptions {
  /** Always show two pages side by side (double-page mode), even in portrait. */
  forceSpread?: boolean;
  sideMargin?: number;
  verticalMargin?: number;
}

/**
 * Two pages side by side when that is reasonably large, otherwise a single
 * page (e.g. tablet in portrait orientation).
 */
export function computeBookSize(width: number, height: number, aspect: number, options: BookSizeOptions = {}): BookSize {
  const { forceSpread = false, sideMargin = BOOK_SIDE_MARGIN, verticalMargin = BOOK_VERTICAL_MARGIN } = options;
  const availW = Math.max(0, width - sideMargin * 2);
  const availH = Math.max(0, height - verticalMargin * 2);
  const twoUp = Math.min(availW / 2, availH * aspect);
  const oneUp = Math.min(availW, availH * aspect);
  const portrait = !forceSpread && oneUp > twoUp * 1.35;
  const pageWidth = Math.floor(portrait ? oneUp : twoUp);
  return { pageWidth, pageHeight: Math.floor(pageWidth / aspect), portrait };
}

/** Which side of the spine a page (0-based flip index) lies on. */
export function pageSide(index: number, portrait: boolean, coverSingle: boolean): 'left' | 'right' {
  if (portrait) return 'right';
  return (index % 2 === 0) === coverSingle ? 'right' : 'left';
}

/** Pages visible for a page-flip index (0-based). Returns 1-based page numbers. */
export function visiblePages(index: number, pageCount: number, portrait: boolean, coverSingle = true): { first: number; last: number } {
  const page = Math.min(pageCount, Math.max(1, index + 1));
  if (portrait) return { first: page, last: page };
  const groups = buildGroups(pageCount, 'double', { coverSingle, multiCount: 4 });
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

const EDGE_LIGHT = '#f2ede1';
const EDGE_DARK = '#d5ccba';

/**
 * Visible page edges of a page block as layered box-shadows: each layer is one
 * "sheet" offset outwards (`direction`: -1 left, +1 right) and slightly down,
 * so the stack shows at the side and the bottom like a real book block.
 */
export function stackShadow(thickness: number, direction: -1 | 1): string {
  if (thickness < 0.5) return 'none';
  const stepX = 0.7;
  const stepY = 0.42;
  const layers = Math.max(1, Math.round(thickness / stepX));
  const parts: string[] = [];
  for (let i = 1; i <= layers; i++) {
    parts.push(`${(direction * i * stepX).toFixed(2)}px ${(i * stepY).toFixed(2)}px 0 ${i % 3 === 0 ? EDGE_DARK : EDGE_LIGHT}`);
  }
  // A thin darker line closes the block, then a soft contact shadow.
  parts.push(`${(direction * (layers + 1) * stepX).toFixed(2)}px ${((layers + 1) * stepY).toFixed(2)}px 0 #b9ae98`);
  parts.push(`${(direction * (thickness + 4)).toFixed(1)}px ${(thickness * 0.5 + 6).toFixed(1)}px 10px rgb(0 0 0 / 0.28)`);
  return parts.join(', ');
}
