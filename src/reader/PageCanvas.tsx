import { memo, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { renderScaleFor } from './layout';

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
    const zoom = Math.max(1, contentZoom);

    // Instant feedback while zooming: scale the current image until the sharp one is ready.
    const current = host.querySelector('canvas');
    if (current?.dataset.zoom) current.style.transform = `scale(${zoom / Number(current.dataset.zoom)})`;

    (async () => {
      const page = await doc.getPage(pageNumber);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const cssScale = Math.min(width / base.width, height / base.height);
      const cssW = base.width * cssScale;
      const cssH = base.height * cssScale;
      setFit({ w: cssW, h: cssH });

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const pixelScale = renderScaleFor(cssW, cssH, dpr * resolution, pagesOnScreen);
      // Visible area in device pixels; the zoomed page is shifted so its centre stays centred.
      const outW = Math.max(1, Math.floor(cssW * pixelScale));
      const outH = Math.max(1, Math.floor(cssH * pixelScale));
      const viewport = page.getViewport({
        scale: cssScale * zoom * pixelScale,
        offsetX: -((cssW * zoom - cssW) / 2) * pixelScale,
        offsetY: -((cssH * zoom - cssH) / 2) * pixelScale,
      });

      const canvas = document.createElement('canvas');
      pending = canvas;
      canvas.width = outW;
      canvas.height = outH;
      canvas.dataset.zoom = String(zoom);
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
  }, [doc, pageNumber, width, height, resolution, pagesOnScreen, contentZoom]);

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
