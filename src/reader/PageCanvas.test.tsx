import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { PageCanvas } from './PageCanvas';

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

describe('PageCanvas page zoom', () => {
  it('renders only the visible, centred part of the enlarged page', async () => {
    const { doc, getViewport, render: renderPage } = makeDoc();
    render(<PageCanvas doc={doc} pageNumber={1} width={300} height={400} contentZoom={1.5} pagesOnScreen={1} />);
    await waitFor(() => expect(renderPage).toHaveBeenCalled());

    const call = getViewport.mock.calls.at(-1)![0];
    // Fit scale 0.5 (600x800 -> 300x400); zoom 1.5 -> 0.75 * pixel scale.
    const pixelScale = call.scale / 0.75;
    expect(call.offsetX).toBeCloseTo(-75 * pixelScale); // (300 * 1.5 - 300) / 2
    expect(call.offsetY).toBeCloseTo(-100 * pixelScale); // (400 * 1.5 - 400) / 2

    const canvas = (renderPage.mock.calls[0] as unknown as [{ canvas: HTMLCanvasElement }])[0].canvas;
    expect(canvas.width).toBe(Math.floor(300 * pixelScale)); // canvas covers the page box only
    expect(canvas.dataset.zoom).toBe('1.5');
  });

  it('renders the full page without offset at zoom 1', async () => {
    const { doc, getViewport, render: renderPage } = makeDoc();
    render(<PageCanvas doc={doc} pageNumber={1} width={300} height={400} pagesOnScreen={1} />);
    await waitFor(() => expect(renderPage).toHaveBeenCalled());
    const call = getViewport.mock.calls.at(-1)![0];
    expect(Math.abs(call.offsetX ?? 0)).toBe(0);
  });
});
