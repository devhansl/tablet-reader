import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { clamp, SCROLL_MAX_ZOOM, SCROLL_MIN_ZOOM, type ResolvedOffset } from './layout';
import { useElementSize } from './hooks';
import { PageCanvas } from './PageCanvas';
import type { ZoomHandle } from './PagedView';

export interface ScrollHandle extends ZoomHandle {
  scrollToPage: (page: number) => void;
}

interface ScrollViewProps {
  ref?: Ref<ScrollHandle>;
  doc: PDFDocumentProxy;
  pageCount: number;
  aspect: number;
  initialPage: number;
  /** Page zoom for the document (crops margins). */
  pageZoom: number;
  /** Section of each page (own adjustment, automatic centring or the section for all pages). */
  pageOffset: (page: number) => ResolvedOffset;
  onPageChange: (current: number, lastVisible: number) => void;
  onToggleUi: () => void;
  onZoomChange: (zoom: number) => void;
}

const PAD = 24;
const GAP = 16;
const MAX_BASE_WIDTH = 1100;
const OVERSCAN = 1;

interface Anchor {
  contentX: number;
  contentY: number;
  viewX: number;
  viewY: number;
  ratio: number;
}

/** Continuous vertical scrolling with page virtualization. */
export function ScrollView({ ref, doc, pageCount, aspect, initialPage, pageZoom, pageOffset, onPageChange, onToggleUi, onZoomChange }: ScrollViewProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(scrollerRef);
  const [zoom, setZoom] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const anchor = useRef<Anchor | null>(null);
  const initialised = useRef(false);
  const frame = useRef(0);

  const baseWidth = Math.min(Math.max(0, size.width - PAD * 2), MAX_BASE_WIDTH);
  const pageWidth = baseWidth * zoom;
  const pageHeight = aspect > 0 ? pageWidth / aspect : 0;
  const stride = pageHeight + GAP;
  const contentWidth = Math.max(size.width, pageWidth + PAD * 2);
  const contentHeight = PAD * 2 + pageCount * stride - GAP;
  const pageLeft = (contentWidth - pageWidth) / 2;

  const pageAt = useCallback(
    (y: number) => (pageHeight > 0 ? clamp(Math.floor((y - PAD + GAP / 2) / stride) + 1, 1, pageCount) : 1),
    [stride, pageHeight, pageCount],
  );

  const scrollToPage = useCallback(
    (page: number) => {
      const el = scrollerRef.current;
      if (el) el.scrollTop = PAD + (clamp(page, 1, pageCount) - 1) * stride - 8;
    },
    [stride, pageCount],
  );

  // Reading position in pages (fractional), used to keep the place when the width changes.
  const docPosition = useRef(Math.max(0, initialPage - 1));
  const previousBase = useRef(baseWidth);

  // Initial position.
  useLayoutEffect(() => {
    if (initialised.current || pageHeight <= 0) return;
    initialised.current = true;
    previousBase.current = baseWidth;
    scrollToPage(initialPage);
    setScrollTop(scrollerRef.current?.scrollTop ?? 0);
  }, [pageHeight, initialPage, scrollToPage, baseWidth]);

  // Keep the reading position when the width changes, e.g. on rotation.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (previousBase.current === baseWidth) return;
    // The first measurement (0 -> real width) is handled by the initial position above.
    const wasMeasured = previousBase.current > 0;
    previousBase.current = baseWidth;
    if (!el || !initialised.current || !wasMeasured || stride <= GAP) return;
    el.scrollTop = PAD + docPosition.current * stride;
    setScrollTop(el.scrollTop);
    // Only the width matters here; zoom changes keep their own pinch anchor.
  }, [baseWidth]);

  // Keep the pinch focus point stable after a zoom change.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = a.contentX * a.ratio - a.viewX;
    el.scrollTop = a.contentY * a.ratio - a.viewY;
    setScrollTop(el.scrollTop);
  }, [zoom]);

  const setZoomAround = useCallback(
    (next: number, viewX: number, viewY: number) => {
      const el = scrollerRef.current;
      if (!el) return;
      const z = clamp(next, SCROLL_MIN_ZOOM, SCROLL_MAX_ZOOM);
      setZoom((current) => {
        if (z === current) return current;
        anchor.current = { contentX: el.scrollLeft + viewX, contentY: el.scrollTop + viewY, viewX, viewY, ratio: z / current };
        return z;
      });
      onZoomChange(z);
    },
    [onZoomChange],
  );

  useImperativeHandle(
    ref,
    () => ({
      scrollToPage,
      zoomBy: (factor) => setZoomAround(zoom * factor, size.width / 2, size.height / 2),
      resetZoom: () => setZoomAround(1, size.width / 2, size.height / 2),
    }),
    [scrollToPage, setZoomAround, zoom, size.width, size.height],
  );

  // Report position.
  const onPageChangeRef = useRef(onPageChange);
  useEffect(() => {
    onPageChangeRef.current = onPageChange;
  });
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !initialised.current || size.height <= 0) return;
    // Read the live position: state may lag one frame behind programmatic scrolling.
    const top = el.scrollTop;
    if (stride > GAP) docPosition.current = Math.max(0, (top - PAD) / stride);
    const current = pageAt(top + size.height * 0.3);
    const lastVisible = pageAt(top + size.height - PAD);
    onPageChangeRef.current(current, top + size.height >= contentHeight - 2 ? pageCount : lastVisible);
  }, [scrollTop, size.height, pageAt, contentHeight, pageCount, stride]);

  // Pinch zoom via touch events: one-finger scrolling stays native.
  const pinchState = useRef<{ dist: number; viewX: number; viewY: number; scale: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const touchInfo = (t: TouchList) => {
      const a = t[0]!;
      const b = t[1]!;
      const rect = el.getBoundingClientRect();
      return {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        viewX: (a.clientX + b.clientX) / 2 - rect.left,
        viewY: (a.clientY + b.clientY) / 2 - rect.top,
      };
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const info = touchInfo(e.touches);
        pinchState.current = { ...info, dist: Math.max(1, info.dist), scale: 1 };
      }
    };
    const onMove = (e: TouchEvent) => {
      const p = pinchState.current;
      const content = contentRef.current;
      if (!p || e.touches.length !== 2 || !content) return;
      if (e.cancelable) e.preventDefault();
      const z = zoomRef.current;
      p.scale = clamp(touchInfo(e.touches).dist / p.dist, SCROLL_MIN_ZOOM / z, SCROLL_MAX_ZOOM / z);
      content.style.transformOrigin = `${el.scrollLeft + p.viewX}px ${el.scrollTop + p.viewY}px`;
      content.style.transform = `scale(${p.scale})`;
    };
    const onEnd = (e: TouchEvent) => {
      const p = pinchState.current;
      if (!p || e.touches.length >= 2) return;
      pinchState.current = null;
      if (contentRef.current) contentRef.current.style.transform = '';
      setZoomAround(zoomRef.current * p.scale, p.viewX, p.viewY);
    };
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      setZoomAround(zoomRef.current * Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [setZoomAround]);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => setScrollTop(scrollerRef.current?.scrollTop ?? 0));
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const first = pageHeight > 0 ? Math.max(1, pageAt(scrollTop) - OVERSCAN) : 1;
  const last = pageHeight > 0 ? Math.min(pageCount, pageAt(scrollTop + size.height) + OVERSCAN) : 0;
  const visible: number[] = [];
  for (let p = first; p <= last; p++) visible.push(p);

  return (
    <div
      ref={scrollerRef}
      className="absolute inset-0 overflow-auto overscroll-contain [touch-action:pan-x_pan-y]"
      onScroll={onScroll}
      onClick={onToggleUi}
      data-testid="scroll-view"
    >
      <div ref={contentRef} className="relative" style={{ width: contentWidth, height: Math.max(contentHeight, 0) }}>
        {pageWidth > 0 &&
          visible.map((page) => (
            <div key={page} className="absolute" style={{ top: PAD + (page - 1) * stride, left: pageLeft }}>
              <PageCanvas doc={doc} pageNumber={page} width={pageWidth} height={pageHeight} pagesOnScreen={Math.max(2, visible.length)} contentZoom={pageZoom} contentOffsetX={pageOffset(page).x} contentOffsetY={pageOffset(page).y} autoCenter={pageOffset(page).auto} autoFit={pageOffset(page).fit} />
            </div>
          ))}
      </div>
    </div>
  );
}
