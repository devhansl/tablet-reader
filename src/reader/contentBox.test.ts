import { describe, expect, it } from 'vitest';
import { centringOffset, detectContentBox } from './contentBox';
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
    expect(resolvePageOffset(base, 7)).toEqual({ x: -1, y: 1, auto: false });
    expect(resolvePageOffset(base, 8)).toEqual({ x: 0.3, y: -0.2, auto: false });
  });

  it('automatic mode centres pages without own adjustment', () => {
    expect(resolvePageOffset({ ...base, pageAlign: 'auto' }, 8)).toEqual({ x: 0, y: 0, auto: true });
    expect(resolvePageOffset({ ...base, pageAlign: 'auto' }, 7).auto).toBe(false);
  });
});
