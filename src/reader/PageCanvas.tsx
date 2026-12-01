import { memo, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { contentShift, renderScaleFor } from './layout';
import { centringOffset, fitZoom, getContentBox } from './contentBox';

interface PageCanvasProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  /** Slot size in CSS pixels; the page is fitted inside, preserving its aspect. */
  width: number;
  height: number;
  /** Extra resolution multiplier, e.g. the current zoom level. */
  resolution?: number;
  /** Number of pages rendered at the same time – used for the memory budget. */
  pagesOnScreen?: number;
  className?: string;
  /** No drop shadow (used inside the book mode, which draws its own paper). */
  flat?: boolean;
  /**
   * Page zoom: the content is enlarged around the centre while the page keeps its size,
   * cropping wide white margins. Only the visible part is rendered.
   */
  contentZoom?: number;
  /** Position of the zoomed section, -1..1 per axis (0 = centre), same for every page. */
  contentOffsetX?: number;
  contentOffsetY?: number;
  /** Centre this page's detected content instead of using the given offsets. */
  autoCenter?: boolean;
  /** Zoom this page so its detected content fills it (overrides contentZoom). */
  autoFit?: boolean;
}

function isCancelled(error: unknown): boolean {
  return error instanceof Error && error.name === 'RenderingCancelledException';
}

/**
 * Renders a PDF page into a canvas. A fresh canvas is rendered off-DOM and
 * swapped in when complete, so re-renders (e.g. after zooming) never flicker.
 */
export const PageCanvas = memo(function PageCanvas({
  doc,
  pageNumber,
  width,
  height,
  resolution = 1,
  pagesOnScreen = 1,
  className = '',
  flat = false,
  contentZoom = 1,
  contentOffsetX = 0,
  contentOffsetY = 0,
  autoCenter = false,
  autoFit = false,
}: PageCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || width <= 0 || height <= 0) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let pending: HTMLCanvasElement | null = null;
    let zoom = Math.max(1, contentZoom);

    // Instant feedback while zooming or moving: transform the current image so its content
    // lands where the new rendering will put it, until the sharp image is ready.
    const current = host.querySelector('canvas');
    // With automatic fitting the new zoom is not known yet either: leave the image as it is.
    if (current?.dataset.zoom && !autoFit) {
      const w = host.offsetWidth;
      const h = host.offsetHeight;
      const zr = Number(current.dataset.zoom);
      const scale = zoom / zr;
      // With automatic centring the new section is not known yet: keep the current one.
      const previewX = autoCenter ? Number(current.dataset.ox) : contentOffsetX;
      const previewY = autoCenter ? Number(current.dataset.oy) : contentOffsetY;
      const tx = contentShift(w, zoom, previewX) - contentShift(w, zr, Number(current.dataset.ox)) * scale;
      const ty = contentShift(h, zoom, previewY) - contentShift(h, zr, Number(current.dataset.oy)) * scale;
      current.style.transformOrigin = '0 0';
      current.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    }

    (async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const cssScale = Math.min(width / base.width, height / base.height);
      const cssW = base.width * cssScale;
      const cssH = base.height * cssScale;
      setFit({ w: cssW, h: cssH });

      let offsetX = contentOffsetX;
      let offsetY = contentOffsetY;
      if (autoFit || (autoCenter && zoom > 1)) {
        const box = await getContentBox(doc, pageNumber);
        if (cancelled) return;
        if (autoFit) zoom = fitZoom(box);
        if (autoCenter) ({ x: offsetX, y: offsetY } = centringOffset(box, zoom));
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const pixelScale = renderScaleFor(cssW, cssH, dpr * resolution, pagesOnScreen);
      // Visible area in device pixels; the zoomed page is shifted to the chosen section.
      const outW = Math.max(1, Math.floor(cssW * pixelScale));
      const outH = Math.max(1, Math.floor(cssH * pixelScale));
      const viewport = page.getViewport({
        scale: cssScale * zoom * pixelScale,
        offsetX: contentShift(cssW, zoom, offsetX) * pixelScale,
        offsetY: contentShift(cssH, zoom, offsetY) * pixelScale,
      });

      const canvas = document.createElement('canvas');
      pending = canvas;
      canvas.width = outW;
      canvas.height = outH;
      canvas.dataset.zoom = String(zoom);
      canvas.dataset.ox = String(offsetX);
      canvas.dataset.oy = String(offsetY);
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';

      const renderTask = page.render({ canvas, viewport });
      task = renderTask;
      await renderTask.promise;
      if (cancelled) return;
      pending = null;
      const old = host.querySelector('canvas');
      host.replaceChildren(canvas);
      if (old) {
        old.width = 0;
        old.height = 0;
      }
      setFailed(false);
    })().catch((error: unknown) => {
      if (!cancelled && !isCancelled(error)) setFailed(true);
    });

    return () => {
      cancelled = true;
      task?.cancel();
      if (pending) {
        pending.width = 0;
        pending.height = 0;
      }
    };
  }, [doc, pageNumber, width, height, resolution, pagesOnScreen, contentZoom, contentOffsetX, contentOffsetY, autoCenter, autoFit]);

  // Release the last canvas on unmount.
  useEffect(() => {
    const host = hostRef.current;
    return () => {
      const canvas = host?.querySelector('canvas');
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  return (
    <div className={`relative flex items-center justify-center ${className}`} style={{ width, height }}>
      <div
        ref={hostRef}
        data-page={pageNumber}
        className={`relative overflow-hidden bg-white ${flat ? '' : 'shadow-[0_1px_3px_rgb(0_0_0/0.18),0_10px_30px_-12px_rgb(0_0_0/0.35)]'}`}
        style={{ width: fit?.w ?? width, height: fit?.h ?? height }}
      />
      {failed && (
        <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-neutral-500">
          Seite {pageNumber} konnte nicht dargestellt werden.
        </div>
      )}
    </div>
  );
});
