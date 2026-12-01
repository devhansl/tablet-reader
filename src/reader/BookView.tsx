import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { PageFlip, type FlipCorner, type PageRect } from 'page-flip';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { useElementSize } from './hooks';
import { PageCanvas } from './PageCanvas';
import { bookState, computeBookSize, stackWidths, visiblePages, visibleSpan } from './bookLayout';

export interface BookHandle {
  next: () => void;
  prev: () => void;
  goTo: (page: number) => void;
}

interface BookViewProps {
  ref?: Ref<BookHandle>;
  doc: PDFDocumentProxy;
  pageCount: number;
  aspect: number;
  initialPage: number;
  /** Duration of the page-turn animation in ms. */
  flipTime: number;
  onPageChange: (first: number, last: number) => void;
  onToggleUi: () => void;
}

/** Pages rendered around the open spread (covers flips in both directions). */
const RENDER_BEHIND = 2;
const RENDER_AHEAD = 3;
const EDGE_ZONE = 0.25;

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

function createPageElements(pageCount: number, portrait: boolean): HTMLElement[] {
  return Array.from({ length: pageCount }, (_, i) => {
    const page = document.createElement('div');
    page.className = 'book-page';
    page.dataset.side = portrait || i % 2 === 0 ? 'right' : 'left';
    if (i === 0) page.dataset.cover = 'front';
    const content = document.createElement('div');
    content.className = 'book-page__content';
    const shade = document.createElement('div');
    shade.className = 'book-page__shade';
    page.append(content, shade);
    return page;
  });
}

/**
 * Realistic book: StPageFlip page curl in HTML mode. All page elements are
 * cheap empty divs; PDF canvases are only rendered (via portals) for the
 * pages around the current spread.
 */
export function BookView({ ref, doc, pageCount, aspect, initialPage, flipTime, onPageChange, onToggleUi }: BookViewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const flipHostRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewportRef);
  const { pageWidth, pageHeight, portrait } = useMemo(() => computeBookSize(size.width, size.height, aspect), [size.width, size.height, aspect]);

  const flipRef = useRef<PageFlip | null>(null);
  const indexRef = useRef(Math.max(0, initialPage - 1));
  const [index, setIndex] = useState(indexRef.current);
  const [contentEls, setContentEls] = useState<HTMLElement[]>([]);
  const [bounds, setBounds] = useState<PageRect | null>(null);

  // (Re)create the flip book whenever its geometry changes.
  useEffect(() => {
    const host = flipHostRef.current;
    if (!host || pageWidth < 80 || pageHeight < 80) return;

    const mount = document.createElement('div');
    mount.className = 'book-flip absolute inset-0';
    host.appendChild(mount);
    const pages = createPageElements(pageCount, portrait);

    const flip = new PageFlip(mount, {
      startPage: Math.min(indexRef.current, pageCount - 1),
      size: 'fixed',
      width: pageWidth,
      height: pageHeight,
      showCover: true,
      usePortrait: true,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: 0.45,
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
  }, [doc, pageCount, pageWidth, pageHeight, portrait, flipTime]);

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

  const { first, last } = visiblePages(index, pageCount, portrait);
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

  // Decoration: cover board and page stacks showing read / unread thickness.
  const state = bookState(first, last, pageCount, portrait);
  const stacks = stackWidths(first, last, pageCount);
  const span = bounds ? visibleSpan(bounds, state, portrait) : null;
  const spine = bounds && !portrait && state === 'open' ? bounds.left + bounds.pageWidth : null;

  const windowStart = Math.max(1, first - RENDER_BEHIND);
  const windowEnd = Math.min(pageCount, last + RENDER_AHEAD);
  const rendered: number[] = [];
  for (let p = windowStart; p <= windowEnd; p++) rendered.push(p);

  return (
    <div
      ref={viewportRef}
      className="absolute inset-0 touch-none overflow-hidden select-none"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      data-testid="book-view"
    >
      {bounds && span && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div
            className="book-board"
            style={{
              left: span.left - stacks.left - 6,
              width: span.right - span.left + stacks.left + stacks.right + 12,
              top: bounds.top - 6,
              height: bounds.height + 12 + Math.max(stacks.left, stacks.right) * 0.4,
            }}
          />
          {stacks.left > 0.5 && (
            <>
              <div className="book-stack book-stack--left" style={{ left: span.left - stacks.left, width: stacks.left, top: bounds.top, height: bounds.height }} />
              <div
                className="book-stack-bottom"
                style={{ left: span.left - stacks.left, width: (spine ?? span.right) - span.left + stacks.left, top: bounds.top + bounds.height, height: stacks.left * 0.4 }}
              />
            </>
          )}
          {stacks.right > 0.5 && (
            <>
              <div className="book-stack book-stack--right" style={{ left: span.right, width: stacks.right, top: bounds.top, height: bounds.height }} />
              <div
                className="book-stack-bottom"
                style={{ left: spine ?? span.left, width: span.right - (spine ?? span.left) + stacks.right, top: bounds.top + bounds.height, height: stacks.right * 0.4 }}
              />
            </>
          )}
        </div>
      )}
      <div ref={flipHostRef} className="absolute inset-0" />
      {contentEls.length === pageCount &&
        rendered.map((p) => {
          const target = contentEls[p - 1];
          return target
            ? createPortal(
                <PageCanvas doc={doc} pageNumber={p} width={pageWidth} height={pageHeight} pagesOnScreen={rendered.length} flat />,
                target,
                `page-${p}`,
              )
            : null;
        })}
    </div>
  );
}
