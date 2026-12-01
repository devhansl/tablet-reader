import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import type { ReaderMode } from '../db/types';
import { clamp, fitGrid, MAX_ZOOM, MIN_ZOOM, type ResolvedOffset } from './layout';
import { useElementSize } from './hooks';
import { PageCanvas } from './PageCanvas';

export interface ZoomHandle {
  zoomBy: (factor: number) => void;
  resetZoom: () => void;
}

interface PagedViewProps {
  ref?: Ref<ZoomHandle>;
  doc: PDFDocumentProxy;
  mode: Extract<ReaderMode, 'single' | 'double' | 'multi'>;
  /** 'slide': pages follow the finger and slide in on every page change. */
  transition?: 'slide' | 'none';
  /** Page zoom for the document (crops margins). */
  pageZoom: number;
  /** Section of each page (own adjustment, automatic centring or the section for all pages). */
  pageOffset: (page: number) => ResolvedOffset;
  pages: readonly number[];
  aspect: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleUi: () => void;
  onZoomChange: (zoom: number) => void;
}

const PADDING = 24;
/** Duration of the slide-in when pages change in sliding mode. */
const SLIDE_MS = 280;
const GAP = 20;
const EDGE_ZONE = 0.22;
const TAP_SLOP = 10;
const SWIPE_DISTANCE = 60;
const DOUBLE_TAP_MS = 280;

interface Point {
  x: number;
  y: number;
}

type Gesture =
  | { kind: 'none' }
  | { kind: 'pending' | 'pan' | 'swipe'; start: Point; startX: number; startY: number; time: number }
  | { kind: 'pinch'; startDist: number; startMid: Point; startZ: number; startX: number; startY: number };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Single and multi-page modes with pinch zoom, pan, swipe and tap zones. */
export function PagedView({
  ref,
  doc,
  mode,
  transition = 'none',
  pages,
  aspect,
  pageZoom,
  pageOffset,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onToggleUi,
  onZoomChange,
}: PagedViewProps) {
  const sliding = transition === 'slide';
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(viewportRef);

  const transform = useRef({ z: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, Point>());
  const gesture = useRef<Gesture>({ kind: 'none' });
  const lastTap = useRef<{ time: number; point: Point } | null>(null);
  const tapTimer = useRef<number | undefined>(undefined);
  const commitTimer = useRef<number | undefined>(undefined);
  const wheelLock = useRef(0);
  const [renderZoom, setRenderZoom] = useState(1);

  const callbacks = useRef({ onPrev, onNext, onToggleUi, onZoomChange, canPrev, canNext });
  useEffect(() => {
    callbacks.current = { onPrev, onNext, onToggleUi, onZoomChange, canPrev, canNext };
  });

  const apply = useCallback((animate: boolean) => {
    const el = contentRef.current;
    if (!el) return;
    const { z, x, y } = transform.current;
    el.style.transition = animate ? 'transform 220ms cubic-bezier(0.2, 0, 0, 1)' : 'none';
    el.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${z})`;
  }, []);

  const clampTransform = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const t = transform.current;
    const w = el.clientWidth;
    const h = el.clientHeight;
    t.z = clamp(t.z, MIN_ZOOM, MAX_ZOOM);
    t.x = clamp(t.x, w - w * t.z, 0);
    t.y = clamp(t.y, h - h * t.z, 0);
  }, []);

  /** Debounced: re-render canvases at the new resolution once a gesture settles. */
  const commitZoom = useCallback(() => {
    window.clearTimeout(commitTimer.current);
    const z = transform.current.z;
    callbacks.current.onZoomChange(z);
    commitTimer.current = window.setTimeout(() => setRenderZoom(z), 250);
  }, []);

  const zoomAt = useCallback(
    (nextZ: number, focus: Point, animate: boolean) => {
      const t = transform.current;
      const z = clamp(nextZ, MIN_ZOOM, MAX_ZOOM);
      t.x = focus.x - (focus.x - t.x) * (z / t.z);
      t.y = focus.y - (focus.y - t.y) * (z / t.z);
      t.z = z;
      clampTransform();
      apply(animate);
      commitZoom();
    },
    [apply, clampTransform, commitZoom],
  );

  const center = (): Point => ({ x: (viewportRef.current?.clientWidth ?? 0) / 2, y: (viewportRef.current?.clientHeight ?? 0) / 2 });

  useImperativeHandle(
    ref,
    () => ({
      zoomBy: (factor) => zoomAt(transform.current.z * factor, center(), true),
      resetZoom: () => zoomAt(1, center(), true),
    }),
    [zoomAt],
  );

  // A new set of pages always starts unzoomed; with sliding it enters from the side it came from.
  const pagesKey = pages.join(',');
  const previousFirst = useRef(pages[0] ?? 0);
  useEffect(() => {
    transform.current = { z: 1, x: 0, y: 0 };
    apply(false);
    window.clearTimeout(commitTimer.current);
    setRenderZoom(1);
    callbacks.current.onZoomChange(1);
    const first = pages[0] ?? 0;
    const direction = Math.sign(first - previousFirst.current);
    previousFirst.current = first;
    const el = contentRef.current;
    if (sliding && direction !== 0 && el && typeof el.animate === 'function') {
      const distance = (viewportRef.current?.clientWidth ?? 0) * 0.55 * direction;
      el.animate(
        [
          { transform: `translate3d(${distance}px, 0, 0)`, opacity: 0.35 },
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
        ],
        { duration: SLIDE_MS, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    }
  }, [pagesKey, mode, apply, sliding]);

  useEffect(
    () => () => {
      window.clearTimeout(tapTimer.current);
      window.clearTimeout(commitTimer.current);
    },
    [],
  );

  const localPoint = (e: { clientX: number; clientY: number }): Point => {
    const rect = viewportRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleTap = (point: Point) => {
    const width = viewportRef.current?.clientWidth ?? 0;
    const zoomed = transform.current.z > 1.01;
    const cb = callbacks.current;
    if (!zoomed && point.x < width * EDGE_ZONE) {
      if (cb.canPrev) cb.onPrev();
      return;
    }
    if (!zoomed && point.x > width * (1 - EDGE_ZONE)) {
      if (cb.canNext) cb.onNext();
      return;
    }
    const now = performance.now();
    const prev = lastTap.current;
    if (prev && now - prev.time < DOUBLE_TAP_MS && dist(prev.point, point) < 40) {
      window.clearTimeout(tapTimer.current);
      lastTap.current = null;
      zoomAt(zoomed ? 1 : 2.5, point, true);
      return;
    }
    lastTap.current = { time: now, point };
    tapTimer.current = window.setTimeout(() => callbacks.current.onToggleUi(), DOUBLE_TAP_MS);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = localPoint(e);
    pointers.current.set(e.pointerId, p);
    const t = transform.current;
    const pts = [...pointers.current.values()];
    if (pts.length === 1) {
      gesture.current = { kind: 'pending', start: p, startX: t.x, startY: t.y, time: performance.now() };
    } else if (pts.length === 2) {
      const [a, b] = pts as [Point, Point];
      gesture.current = { kind: 'pinch', startDist: Math.max(1, dist(a, b)), startMid: mid(a, b), startZ: t.z, startX: t.x, startY: t.y };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = localPoint(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;
    const t = transform.current;

    if (g.kind === 'pinch') {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const [a, b] = pts as [Point, Point];
      const m = mid(a, b);
      const z = clamp((g.startZ * dist(a, b)) / g.startDist, MIN_ZOOM * 0.85, MAX_ZOOM);
      t.x = m.x - (g.startMid.x - g.startX) * (z / g.startZ);
      t.y = m.y - (g.startMid.y - g.startY) * (z / g.startZ);
      t.z = z;
      if (z >= MIN_ZOOM) clampTransform();
      apply(false);
      return;
    }
    if (g.kind === 'none') return;

    const dx = p.x - g.start.x;
    const dy = p.y - g.start.y;
    if (g.kind === 'pending' && Math.hypot(dx, dy) > TAP_SLOP) {
      gesture.current = { ...g, kind: t.z > 1.01 ? 'pan' : 'swipe' };
    }
    const current = gesture.current;
    if (current.kind === 'pan') {
      t.x = current.startX + dx;
      t.y = current.startY + dy;
      clampTransform();
      apply(false);
    } else if (current.kind === 'swipe') {
      // Light rubber-band feedback while swiping.
      const allowed = (dx < 0 && callbacks.current.canNext) || (dx > 0 && callbacks.current.canPrev);
      // Sliding: the pages follow the finger; otherwise a light rubber band.
      t.x = dx * (allowed ? (sliding ? 1 : 0.35) : 0.12);
      apply(false);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = localPoint(e);
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    const t = transform.current;

    if (g.kind === 'pinch') {
      // The zoom level is final once the first finger lifts (fingers rarely lift together);
      // a remaining finger continues as a pan.
      if (t.z < MIN_ZOOM) zoomAt(1, center(), true);
      else commitZoom();
      const rest = [...pointers.current.values()][0];
      gesture.current = rest ? { kind: 'pan', start: rest, startX: t.x, startY: t.y, time: performance.now() } : { kind: 'none' };
      return;
    }
    if (pointers.current.size > 0) return;
    gesture.current = { kind: 'none' };

    if (e.type === 'pointercancel') {
      if (g.kind === 'swipe') {
        t.x = 0;
        apply(true);
      }
      return;
    }
    if (g.kind === 'pending') {
      handleTap(p);
    } else if (g.kind === 'swipe') {
      const dx = p.x - g.start.x;
      const dy = p.y - g.start.y;
      t.x = 0;
      apply(true);
      if (Math.abs(dx) > SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.2) {
        if (dx < 0 && callbacks.current.canNext) callbacks.current.onNext();
        if (dx > 0 && callbacks.current.canPrev) callbacks.current.onPrev();
      }
    }
  };

  const onWheel = (e: WheelEvent) => {
    const t = transform.current;
    e.preventDefault();
    if (e.ctrlKey) {
      zoomAt(t.z * Math.exp(-e.deltaY * 0.01), localPoint(e), false);
    } else if (t.z > 1.01) {
      t.x -= e.deltaX;
      t.y -= e.deltaY;
      clampTransform();
      apply(false);
    } else {
      const now = performance.now();
      if (now < wheelLock.current || Math.abs(e.deltaY) < 8) return;
      wheelLock.current = now + 350;
      const cb = callbacks.current;
      if (e.deltaY > 0 && cb.canNext) cb.onNext();
      if (e.deltaY < 0 && cb.canPrev) cb.onPrev();
    }
  };

  const wheelHandler = useRef(onWheel);
  wheelHandler.current = onWheel;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const listener = (e: WheelEvent) => wheelHandler.current(e);
    el.addEventListener('wheel', listener, { passive: false });
    return () => el.removeEventListener('wheel', listener);
  }, []);

  // Layout of the current group.
  const availW = Math.max(0, size.width - PADDING * 2);
  const availH = Math.max(0, size.height - PADDING * 2);
  // Double pages always use the size of a two-page spread, so a single title page
  // stands centred at the same size instead of growing.
  const fit =
    mode === 'double'
      ? fitGrid(availW, availH, aspect, 2, 0, 2)
      : fitGrid(availW, availH, aspect, mode === 'multi' ? Math.max(pages.length, 1) : 1, mode === 'multi' ? GAP : 0);
  const cols = mode === 'double' ? pages.length : fit.cols;

  return (
    <div
      ref={viewportRef}
      className="absolute inset-0 touch-none overflow-hidden select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      data-testid="paged-view"
    >
      <div ref={contentRef} className="absolute inset-0 flex origin-top-left items-center justify-center will-change-transform">
        {size.width > 0 && fit.pageWidth > 0 && (
          <div className="relative grid" style={{ gridTemplateColumns: `repeat(${cols}, ${fit.pageWidth}px)`, gap: mode === 'multi' ? GAP : 0 }}>
            {pages.map((page) => (
              <PageCanvas
                key={page}
                doc={doc}
                pageNumber={page}
                width={fit.pageWidth}
                height={fit.pageHeight}
                resolution={renderZoom}
                pagesOnScreen={pages.length}
                contentZoom={pageZoom} contentOffsetX={pageOffset(page).x} contentOffsetY={pageOffset(page).y} autoCenter={pageOffset(page).auto} autoFit={pageOffset(page).fit}
              />
            ))}
            {mode === 'double' && pages.length === 2 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-1/2 w-16 -translate-x-1/2 bg-[linear-gradient(90deg,transparent,rgb(0_0_0/0.10)_45%,rgb(0_0_0/0.18)_50%,rgb(0_0_0/0.10)_55%,transparent)]"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
