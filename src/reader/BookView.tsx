import { useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { PageFlip, type FlipCorner, type PageRect } from 'page-flip';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { useElementSize } from './hooks';
import { PageCanvas } from './PageCanvas';
import type { ResolvedOffset } from './layout';
import { PLAIN_MARGIN, bookState, computeBookSize, pageSide, stackShadow, stackWidths, visiblePages, visibleSpan } from './bookLayout';

export interface BookHandle {
  next: () => void;
  prev: () => void;
  goTo: (page: number) => void;
}

/** 'book': realistic book (cover board, page stacks, paper). 'plain': double pages with the same page flip. */
export type FlipVariant = 'book' | 'plain';

interface BookViewProps {
  ref?: Ref<BookHandle>;
  doc: PDFDocumentProxy;
  pageCount: number;
  aspect: number;
  initialPage: number;
  variant: FlipVariant;
  /** Plain variant: first page on its own (the book variant always has a cover). */
  coverSingle: boolean;
  /** Page zoom (crops margins), applied inside each page. */
  pageZoom: number;
  /** Section of each page (own adjustment, automatic centring or the section for all pages). */
  pageOffset: (page: number) => ResolvedOffset;
  /** Duration of the page-turn animation in ms. */
  flipTime: number;
  onPageChange: (first: number, last: number) => void;
  onToggleUi: () => void;
}

/** Pages rendered around the open spread (covers flips in both directions). */
const RENDER_BEHIND = 2;
const RENDER_AHEAD = 3;
const EDGE_ZONE = 0.25;
/** Cover board overhang around the page block. */
const BOARD_SIDE = 12;
const BOARD_TOP = 10;
const BOARD_BOTTOM = 12;

/**
 * StPageFlip 2.0.7 computes the start point of flipNext/flipPrev without the
 * book's offset inside its container, so with `disableFlipByClick` flipPrev is
 * rejected (and flipNext only works by chance). Both are replaced with correct
 * corner coordinates; this also fixes swipes and flip(page), which use them.
 */
function patchFlipCorners(flip: PageFlip): void {
  const controller = flip.getFlipController();
  const point = (side: 'left' | 'right', corner: FlipCorner) => {
    const r = flip.getBoundsRect();
    return {
      x: side === 'right' ? r.left + r.pageWidth * 2 - 10 : r.left + 10,
      y: corner === 'top' ? r.top + 1 : r.top + r.height - 2,
    };
  };
  controller.flipNext = (corner) => controller.flip(point('right', corner));
  controller.flipPrev = (corner) => controller.flip(point('left', corner));
}

function createPageElements(pageCount: number, portrait: boolean, variant: FlipVariant, coverSingle: boolean): HTMLElement[] {
  return Array.from({ length: pageCount }, (_, i) => {
    const page = document.createElement('div');
    page.className = variant === 'book' ? 'book-page' : 'book-page book-page--plain';
    page.dataset.side = pageSide(i, portrait, coverSingle);
    if (i === 0 && coverSingle && variant === 'book') page.dataset.cover = 'front';
    const content = document.createElement('div');
    content.className = 'book-page__content';
    const shade = document.createElement('div');
    shade.className = 'book-page__shade';
    page.append(content, shade);
    return page;
  });
}

/**
 * Page-flip view (StPageFlip, HTML mode). All page elements are cheap empty
 * divs; PDF canvases are only rendered (via portals) around the current spread.
 */
export function BookView({
  ref,
  doc,
  pageCount,
  aspect,
  initialPage,
  variant,
  coverSingle: coverSingleProp,
  pageZoom,
  pageOffset,
  flipTime,
  onPageChange,
  onToggleUi,
}: BookViewProps) {
  const isBook = variant === 'book';
  const coverSingle = isBook || coverSingleProp;
  const viewportRef = useRef<HTMLDivElement>(null);
  const flipHostRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewportRef);
  const { pageWidth, pageHeight, portrait } = useMemo(
    () =>
      computeBookSize(size.width, size.height, aspect, isBook ? {} : { forceSpread: true, sideMargin: PLAIN_MARGIN, verticalMargin: PLAIN_MARGIN }),
    [size.width, size.height, aspect, isBook],
  );

  const flipRef = useRef<PageFlip | null>(null);
  const indexRef = useRef(Math.max(0, initialPage - 1));
  const [index, setIndex] = useState(indexRef.current);
  const [contentEls, setContentEls] = useState<HTMLElement[]>([]);
  const [bounds, setBounds] = useState<PageRect | null>(null);

  // (Re)create the flip book whenever its geometry or layout changes.
  useEffect(() => {
    const host = flipHostRef.current;
    if (!host || pageWidth < 80 || pageHeight < 80) return;

    const mount = document.createElement('div');
    mount.className = 'book-flip';
    // Inline: page-flip's own stylesheet sets `.stf__parent { position: relative }`, which
    // would shrink the container to one page height and pin the book to the top edge.
    Object.assign(mount.style, { position: 'absolute', inset: '0' });
    host.appendChild(mount);
    const pages = createPageElements(pageCount, portrait, variant, coverSingle);

    const flip = new PageFlip(mount, {
      startPage: Math.min(indexRef.current, pageCount - 1),
      size: 'fixed',
      width: pageWidth,
      height: pageHeight,
      showCover: coverSingle,
      // The double-page mode always shows a spread; the book may fall back to one page.
      usePortrait: isBook,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: isBook ? 0.5 : 0.35,
      flippingTime: flipTime,
      mobileScrollSupport: false,
      useMouseEvents: true,
      showPageCorners: true,
      disableFlipByClick: true,
      swipeDistance: 30,
      startZIndex: 0,
    });
    const sync = () => {
      indexRef.current = flip.getCurrentPageIndex();
      setIndex(indexRef.current);
      setBounds({ ...flip.getBoundsRect() });
    };
    flip.on('flip', sync);
    flip.on('changeOrientation', sync);
    flip.loadFromHTML(pages);
    patchFlipCorners(flip);
    flipRef.current = flip;
    setContentEls(pages.map((p) => p.firstElementChild as HTMLElement));
    sync();

    return () => {
      flipRef.current = null;
      setContentEls([]);
      flip.destroy();
      mount.remove();
    };
  }, [doc, pageCount, pageWidth, pageHeight, portrait, flipTime, variant, coverSingle, isBook]);

  useImperativeHandle(
    ref,
    () => ({
      next: () => flipRef.current?.flipNext('bottom'),
      prev: () => flipRef.current?.flipPrev('bottom'),
      goTo: (page) => {
        const flip = flipRef.current;
        if (!flip) return;
        const target = Math.min(pageCount, Math.max(1, page)) - 1;
        // Animate short jumps, jump directly across long distances.
        if (Math.abs(target - indexRef.current) <= 3) flip.flip(target);
        else {
          flip.turnToPage(target);
          indexRef.current = flip.getCurrentPageIndex();
          setIndex(indexRef.current);
        }
      },
    }),
    [pageCount],
  );

  const { first, last } = visiblePages(index, pageCount, portrait, coverSingle);
  const onPageChangeRef = useRef(onPageChange);
  useEffect(() => {
    onPageChangeRef.current = onPageChange;
  });
  useEffect(() => onPageChangeRef.current(first, last), [first, last]);

  // Tap zones: edges turn pages, the centre toggles the toolbars.
  const tap = useRef<{ x: number; y: number; t: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    tap.current = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const start = tap.current;
    tap.current = null;
    if (!start || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10 || performance.now() - start.t > 350) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    // Let page-flip handle corner clicks first; ignore the tap if it started a flip.
    window.setTimeout(() => {
      const flip = flipRef.current;
      if (!flip || flip.getState() !== 'read') return;
      if (x < EDGE_ZONE) flip.flipPrev('bottom');
      else if (x > 1 - EDGE_ZONE) flip.flipNext('bottom');
      else onToggleUi();
    }, 0);
  };

  const state = isBook ? bookState(first, last, pageCount, portrait) : 'open';
  const span = bounds ? visibleSpan(bounds, state, portrait) : null;
  const spine = bounds && !portrait && state === 'open' ? bounds.left + bounds.pageWidth : null;

  const windowStart = Math.max(1, first - RENDER_BEHIND);
  const windowEnd = Math.min(pageCount, last + RENDER_AHEAD);
  const rendered: number[] = [];
  for (let p = windowStart; p <= windowEnd; p++) rendered.push(p);

  return (
    <div
      ref={viewportRef}
      className={`absolute inset-0 touch-none overflow-hidden select-none ${isBook ? 'book-surface' : ''}`}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      data-testid="book-view"
      data-variant={variant}
    >
      {bounds && span && (isBook ? <BookDecoration bounds={bounds} span={span} spine={spine} first={first} last={last} pageCount={pageCount} /> : <PlainDecoration bounds={bounds} span={span} />)}
      <div ref={flipHostRef} className="absolute inset-0" />
      {isBook && bounds && span && (
        <div
          aria-hidden="true"
          className="book-light pointer-events-none absolute"
          style={{ left: span.left, width: span.right - span.left, top: bounds.top, height: bounds.height }}
        />
      )}
      {contentEls.length === pageCount &&
        rendered.map((p) => {
          const target = contentEls[p - 1];
          return target
            ? createPortal(
                <PageCanvas doc={doc} pageNumber={p} width={pageWidth} height={pageHeight} pagesOnScreen={rendered.length} contentZoom={pageZoom} contentOffsetX={pageOffset(p).x} contentOffsetY={pageOffset(p).y} autoCenter={pageOffset(p).auto} flat />,
                target,
                `page-${p}`,
              )
            : null;
        })}
    </div>
  );
}

interface DecorationProps {
  bounds: PageRect;
  span: { left: number; right: number };
}

/** Cover board, page blocks with visible edges (read pages left, unread right). */
function BookDecoration({ bounds, span, spine, first, last, pageCount }: DecorationProps & { spine: number | null; first: number; last: number; pageCount: number }) {
  const stacks = stackWidths(first, last, pageCount);
  const left = stackShadow(stacks.left, -1);
  const right = stackShadow(stacks.right, 1);
  const blocks: { from: number; to: number; shadow: string }[] =
    spine !== null
      ? [
          { from: span.left, to: spine, shadow: left },
          { from: spine, to: span.right, shadow: right },
        ]
      : [{ from: span.left, to: span.right, shadow: [left, right].filter((s) => s !== 'none').join(', ') || 'none' }];
  const depth = Math.max(stacks.left, stacks.right) * 0.42;
  const board: CSSProperties = {
    left: span.left - stacks.left - BOARD_SIDE,
    width: span.right - span.left + stacks.left + stacks.right + BOARD_SIDE * 2,
    top: bounds.top - BOARD_TOP,
    height: bounds.height + depth + BOARD_TOP + BOARD_BOTTOM,
  };

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <div className="book-board" style={board}>
        {spine !== null && <div className="book-board__spine" style={{ left: spine - (board.left as number) - 9 }} />}
      </div>
      {blocks.map((b, i) => (
        <div key={i} className="book-block" style={{ left: b.from, width: b.to - b.from, top: bounds.top, height: bounds.height, boxShadow: b.shadow }} />
      ))}
    </div>
  );
}

/** Plain double pages: one soft shadow under the visible sheets. */
function PlainDecoration({ bounds, span }: DecorationProps) {
  return (
    <div
      aria-hidden="true"
      className="flip-sheet pointer-events-none absolute"
      style={{ left: span.left, width: span.right - span.left, top: bounds.top, height: bounds.height }}
    />
  );
}
