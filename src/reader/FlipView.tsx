import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { PageFlip, type FlipCorner, type PageRect } from 'page-flip';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { useElementSize } from './hooks';
import { PageCanvas } from './PageCanvas';
import type { ResolvedOffset } from './layout';
import { computeFlipSize, pageSide, singlePageShift, visiblePages } from './flipLayout';

export interface FlipHandle {
  next: () => void;
  prev: () => void;
  goTo: (page: number) => void;
}

interface FlipViewProps {
  ref?: Ref<FlipHandle>;
  doc: PDFDocumentProxy;
  pageCount: number;
  aspect: number;
  initialPage: number;
  /** First page on its own (centred, like a title page). */
  coverSingle: boolean;
  /** Page zoom for the document (crops margins). */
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

function createPageElements(pageCount: number, coverSingle: boolean): HTMLElement[] {
  return Array.from({ length: pageCount }, (_, i) => {
    const page = document.createElement('div');
    page.className = 'flip-page';
    page.dataset.side = pageSide(i, coverSingle);
    const content = document.createElement('div');
    content.className = 'flip-page__content';
    const shade = document.createElement('div');
    shade.className = 'flip-page__shade';
    page.append(content, shade);
    return page;
  });
}

/**
 * Double pages with a page-turn animation (StPageFlip, HTML mode). All page
 * elements are cheap empty divs; PDF canvases are only rendered (via portals)
 * around the current spread.
 */
export function FlipView({ ref, doc, pageCount, aspect, initialPage, coverSingle, pageZoom, pageOffset, flipTime, onPageChange, onToggleUi }: FlipViewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const flipHostRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewportRef);
  const { pageWidth, pageHeight } = useMemo(() => computeFlipSize(size.width, size.height, aspect), [size.width, size.height, aspect]);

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
    // would shrink the container to one page height and pin the pages to the top edge.
    Object.assign(mount.style, { position: 'absolute', inset: '0' });
    host.appendChild(mount);
    const pages = createPageElements(pageCount, coverSingle);

    const flip = new PageFlip(mount, {
      startPage: Math.min(indexRef.current, pageCount - 1),
      size: 'fixed',
      width: pageWidth,
      height: pageHeight,
      showCover: coverSingle,
      usePortrait: false,
      autoSize: false,
      drawShadow: true,
      maxShadowOpacity: 0.3,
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
  }, [doc, pageCount, pageWidth, pageHeight, flipTime, coverSingle]);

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

  const { first, last } = visiblePages(index, pageCount, coverSingle);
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

  // A page standing alone (title page, single last page) is centred instead of leaving a gap.
  const shift = singlePageShift(first, last, coverSingle) * pageWidth;
  const single = first === last;
  const sheet = bounds
    ? {
        left: bounds.left + (single ? (pageSide(first - 1, coverSingle) === 'right' ? bounds.pageWidth : 0) : 0),
        width: single ? bounds.pageWidth : bounds.width,
        top: bounds.top,
        height: bounds.height,
      }
    : null;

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
      data-testid="flip-view"
    >
      <div className="absolute inset-0 transition-transform duration-300 ease-out" style={{ transform: `translateX(${shift}px)` }} data-testid="flip-stage">
        {sheet && <div aria-hidden="true" className="flip-sheet pointer-events-none absolute" style={sheet} />}
        <div ref={flipHostRef} className="absolute inset-0" />
      </div>
      {contentEls.length === pageCount &&
        rendered.map((p) => {
          const target = contentEls[p - 1];
          const offset = pageOffset(p);
          return target
            ? createPortal(
                <PageCanvas
                  doc={doc}
                  pageNumber={p}
                  width={pageWidth}
                  height={pageHeight}
                  pagesOnScreen={rendered.length}
                  contentZoom={pageZoom}
                  contentOffsetX={offset.x}
                  contentOffsetY={offset.y}
                  autoCenter={offset.auto}
                  autoFit={offset.fit}
                  flat
                />,
                target,
                `page-${p}`,
              )
            : null;
        })}
    </div>
  );
}
