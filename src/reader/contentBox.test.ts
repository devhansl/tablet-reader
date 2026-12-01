import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import type { PDFDocumentProxy } from '../pdf/pdfjs';
import { db } from '../db/db';
import { attachDetectionStore, centringOffset, detectContentBox, DETECTION_VERSION, fitZoom, getContentBox } from './contentBox';
import { contentShift, resolvePageOffset } from './layout';

/** White RGBA page with black rectangles (x0, y0, x1, y1 in px). */
function page(width: number, height: number, ...rects: [number, number, number, number][]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (const [x0, y0, x1, y1] of rects) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 3);
  }
  return data;
}

describe('detectContentBox', () => {
  it('finds the text block of a page with uneven margins', () => {
    const box = detectContentBox(page(100, 140, [55, 10, 90, 80]), 100, 140)!;
    expect(box.left).toBeCloseTo(0.55);
    expect(box.right).toBeCloseTo(0.9);
    expect(box.top).toBeCloseTo(10 / 140);
    expect(box.bottom).toBeCloseTo(80 / 140);
  });

  it('ignores dark scanner shadows at the page edges', () => {
    const box = detectContentBox(page(100, 140, [0, 0, 6, 140], [30, 40, 70, 100]), 100, 140)!;
    expect(box.left).toBeCloseTo(0.3);
    expect(box.right).toBeCloseTo(0.7);
  });

  it('returns null for a blank page', () => {
    expect(detectContentBox(page(50, 70), 50, 70)).toBeNull();
  });
});

describe('centringOffset', () => {
  it('moves the section so the content centre ends up in the middle', () => {
    const box = { left: 0.55, right: 0.9, top: 0.1, bottom: 0.5 }; // centre (0.725, 0.3)
    const zoom = 2;
    const { x, y } = centringOffset(box, zoom);
    // Check the result geometrically: content centre position inside a 100 px page box.
    const centreX = 0.725 * 100 * zoom + contentShift(100, zoom, x);
    const centreY = 0.3 * 100 * zoom + contentShift(100, zoom, y);
    expect(centreX).toBeCloseTo(50);
    expect(centreY).toBeCloseTo(50);
  });

  it('is neutral for centred content, blank pages and 100 % zoom', () => {
    expect(centringOffset({ left: 0.2, right: 0.8, top: 0.1, bottom: 0.9 }, 2)).toEqual({ x: 0, y: 0 });
    expect(centringOffset(null, 2)).toEqual({ x: 0, y: 0 });
    expect(centringOffset({ left: 0.6, right: 0.9, top: 0, bottom: 1 }, 1)).toEqual({ x: 0, y: 0 });
  });

  it('stops at the page edge when the content is too far out', () => {
    expect(centringOffset({ left: 0.95, right: 1, top: 0.4, bottom: 0.6 }, 1.2).x).toBe(1);
  });
});

describe('resolvePageOffset', () => {
  const base = { pageAlign: 'all' as const, pageOffsetX: 0.3, pageOffsetY: -0.2, pageOffsets: { '7': { x: -1, y: 1 } } };

  it('single-page adjustment wins, otherwise the section for all pages', () => {
    expect(resolvePageOffset(base, 7)).toEqual({ x: -1, y: 1, auto: false, fit: false });
    expect(resolvePageOffset(base, 8)).toEqual({ x: 0.3, y: -0.2, auto: false, fit: false });
  });

  it('automatic mode centres pages without own adjustment', () => {
    expect(resolvePageOffset({ ...base, pageAlign: 'auto' }, 8)).toEqual({ x: 0, y: 0, auto: true, fit: false });
    expect(resolvePageOffset({ ...base, pageAlign: 'auto' }, 7).auto).toBe(false);
  });
});

describe('fitZoom (remove margins automatically)', () => {
  it('zooms until the content plus a small margin fills the page', () => {
    // Content 40 % wide, 50 % high -> limited by the height: 1 / (0.5 + 0.07).
    expect(fitZoom({ left: 0.3, right: 0.7, top: 0.2, bottom: 0.7 })).toBeCloseTo(1 / 0.57);
  });

  it('does not zoom full pages or blank pages and stays within limits', () => {
    expect(fitZoom({ left: 0, right: 1, top: 0, bottom: 1 })).toBe(1);
    expect(fitZoom(null)).toBe(1);
    expect(fitZoom({ left: 0.49, right: 0.51, top: 0.49, bottom: 0.51 })).toBe(3);
  });

  it('fitting always centres the content unless a page has its own adjustment', () => {
    const base = { pageAlign: 'all' as const, pageOffsetX: 0.5, pageOffsetY: 0, pageOffsets: { '2': { x: 1, y: 0 } }, pageFit: true };
    expect(resolvePageOffset(base, 1)).toEqual({ x: 0, y: 0, auto: true, fit: true });
    expect(resolvePageOffset(base, 2)).toEqual({ x: 1, y: 0, auto: false, fit: true });
  });
});

describe('stored detections', () => {
  it('reuses detections stored for the book instead of rendering again', async () => {
    await db.pageBoxes.put({ bookId: 'b', page: 3, v: DETECTION_VERSION, box: { left: 0.1, top: 0.2, right: 0.5, bottom: 0.6 } });
    await db.pageBoxes.put({ bookId: 'b', page: 4, v: DETECTION_VERSION - 1, box: { left: 0, top: 0, right: 1, bottom: 1 } });
    const getPage = vi.fn(async () => {
      throw new Error('should not render page 3');
    });
    const doc = { getPage } as unknown as PDFDocumentProxy;
    attachDetectionStore(doc, 'b');
    expect(await getContentBox(doc, 3)).toEqual({ left: 0.1, top: 0.2, right: 0.5, bottom: 0.6 });
    expect(getPage).not.toHaveBeenCalled();
    // Outdated detection version: detected again (fails here -> null), not reused.
    expect(await getContentBox(doc, 4)).toBeNull();
    expect(getPage).toHaveBeenCalledTimes(1);
  });
});
