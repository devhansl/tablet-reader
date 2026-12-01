import { describe, expect, it } from 'vitest';
import { computeFlipSize, pageSide, singlePageShift, visiblePages } from './flipLayout';

describe('computeFlipSize', () => {
  it('fits two pages side by side in landscape and in portrait', () => {
    const landscape = computeFlipSize(1480, 924, 0.707);
    expect(landscape.pageWidth * 2).toBeLessThanOrEqual(1480 - 40);
    expect(landscape.pageHeight).toBeLessThanOrEqual(924 - 40);
    const portrait = computeFlipSize(924, 1480, 0.707);
    expect(portrait.pageWidth * 2).toBeLessThanOrEqual(924 - 40);
  });
});

describe('pageSide and visiblePages', () => {
  it('places pages with and without a single title page', () => {
    expect([0, 1, 2].map((i) => pageSide(i, true))).toEqual(['right', 'left', 'right']);
    expect([0, 1, 2].map((i) => pageSide(i, false))).toEqual(['left', 'right', 'left']);
  });

  it('computes the spreads', () => {
    expect(visiblePages(0, 10, true)).toEqual({ first: 1, last: 1 });
    expect(visiblePages(2, 10, true)).toEqual({ first: 2, last: 3 });
    expect(visiblePages(9, 10, true)).toEqual({ first: 10, last: 10 });
    expect(visiblePages(3, 10, false)).toEqual({ first: 3, last: 4 });
  });
});

describe('singlePageShift', () => {
  it('centres a page standing alone and leaves spreads in place', () => {
    expect(singlePageShift(1, 1, true)).toBe(-0.5); // title page right of the spine -> move left
    expect(singlePageShift(10, 10, true)).toBe(0.5); // last page left of the spine -> move right
    expect(singlePageShift(9, 9, false)).toBe(0.5); // odd page count without title page: last page opens a spread (left)
    expect(singlePageShift(2, 3, true)).toBe(0);
  });
});
