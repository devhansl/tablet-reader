import { describe, expect, it } from 'vitest';
import { buildGroups, fitGrid, groupIndexOf, progressFor, renderScaleFor, MAX_CANVAS_PIXELS } from './layout';

const opts = { coverSingle: true, multiCount: 4 as const };

describe('buildGroups', () => {
  it('single mode: one page per screen', () => {
    expect(buildGroups(3, 'single', opts)).toEqual([[1], [2], [3]]);
  });

  it('double mode with single cover page', () => {
    expect(buildGroups(6, 'double', opts)).toEqual([[1], [2, 3], [4, 5], [6]]);
  });

  it('double mode without single cover page', () => {
    expect(buildGroups(5, 'double', { ...opts, coverSingle: false })).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('multi mode chunks by page count per screen', () => {
    expect(buildGroups(7, 'multi', { ...opts, multiCount: 3 })).toEqual([[1, 2, 3], [4, 5, 6], [7]]);
  });

  it('handles empty documents', () => {
    expect(buildGroups(0, 'single', opts)).toEqual([]);
  });
});

describe('groupIndexOf', () => {
  const groups = buildGroups(9, 'double', opts); // [1] [2,3] [4,5] [6,7] [8,9]
  it('finds the group containing a page', () => {
    expect(groupIndexOf(groups, 1)).toBe(0);
    expect(groupIndexOf(groups, 3)).toBe(1);
    expect(groupIndexOf(groups, 8)).toBe(4);
    expect(groupIndexOf(groups, 9)).toBe(4);
  });
  it('clamps out-of-range pages', () => {
    expect(groupIndexOf(groups, 0)).toBe(0);
    expect(groupIndexOf(groups, 99)).toBe(4);
  });
});

describe('fitGrid', () => {
  it('fits a single page by height in landscape', () => {
    const fit = fitGrid(1600, 1000, 0.7, 1, 0);
    expect(fit.pageHeight).toBeCloseTo(1000);
    expect(fit.pageWidth).toBeCloseTo(700);
  });

  it('chooses the layout with the largest pages', () => {
    expect(fitGrid(1600, 900, 0.7, 3, 20).cols).toBe(3); // landscape: one row
    expect(fitGrid(900, 1400, 0.7, 4, 20)).toMatchObject({ cols: 2, rows: 2 }); // portrait: 2x2
  });

  it('respects fixed column counts', () => {
    expect(fitGrid(1000, 1000, 0.7, 2, 0, 2).cols).toBe(2);
  });
});

describe('renderScaleFor', () => {
  it('keeps the desired scale when within budget', () => {
    expect(renderScaleFor(800, 1100, 2, 1)).toBe(2);
  });
  it('caps canvas size for heavy zoom', () => {
    const scale = renderScaleFor(800, 1100, 10, 1);
    expect(800 * 1100 * scale * scale).toBeLessThanOrEqual(MAX_CANVAS_PIXELS + 1);
  });
});

describe('progressFor', () => {
  it('uses the last visible page', () => {
    expect(progressFor(50, 100)).toBe(0.5);
    expect(progressFor(100, 100)).toBe(1);
    expect(progressFor(1, 0)).toBe(0);
  });
});
