import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { PageCanvas } from './PageCanvas';

// Content occupies the right half of the page, 40 % high, centred vertically.
vi.mock('./contentBox', async (importActual) => ({
  ...(await importActual<typeof import('./contentBox')>()),
  getContentBox: async () => ({ left: 0.5, right: 0.9, top: 0.3, bottom: 0.7 }),
}));

function makeDoc() {
  const getViewport = vi.fn(({ scale, offsetX = 0, offsetY = 0 }: { scale: number; offsetX?: number; offsetY?: number }) => ({
    width: 600 * scale,
    height: 800 * scale,
    offsetX,
    offsetY,
  }));
  const render = vi.fn(() => ({ promise: Promise.resolve(), cancel: () => {} }));
  const doc = { getPage: async () => ({ getViewport, render }) } as unknown as PDFDocumentProxy;
  return { doc, getViewport, render };
}

describe('PageCanvas', () => {
  it('renders the whole page without Auto-Frame', async () => {
    const { doc, getViewport, render: renderPage } = makeDoc();
    render(<PageCanvas doc={doc} pageNumber={1} width={300} height={400} pagesOnScreen={1} />);
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    const call = getViewport.mock.calls.at(-1)![0];
    expect(Math.abs(call.offsetX ?? 0)).toBe(0);
    expect(Math.abs(call.offsetY ?? 0)).toBe(0);
  });

  it('Auto-Frame: zooms to the content and centres it, rendering only the page box', async () => {
    const { doc, getViewport, render: renderPage } = makeDoc();
    render(<PageCanvas doc={doc} pageNumber={1} width={300} height={400} pagesOnScreen={1} autoFit />);
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    const call = getViewport.mock.calls.at(-1)![0];
    // Content 40 % wide + 2 × 3.5 % margin -> zoom 1 / 0.47.
    const zoom = 1 / 0.47;
    const pixelScale = call.scale / (0.5 * zoom);
    // Content centre (0.7 of the width) lands in the middle of the 300 px box.
    expect((0.7 * 300 * zoom + call.offsetX! / pixelScale)).toBeCloseTo(150, 0);
    expect((0.5 * 400 * zoom + call.offsetY! / pixelScale)).toBeCloseTo(200, 0);
    const canvas = (renderPage.mock.calls[0] as unknown as [{ canvas: HTMLCanvasElement }])[0].canvas;
    expect(canvas.width).toBe(Math.floor(300 * pixelScale));
    expect(Number(canvas.dataset.zoom)).toBeCloseTo(zoom);
  });
});
