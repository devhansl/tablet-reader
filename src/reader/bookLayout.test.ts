import { describe, expect, it } from 'vitest';
import { bookState, computeBookSize, maxStackWidth, stackWidths, visiblePages, visibleSpan } from './bookLayout';

describe('computeBookSize', () => {
  it('opens a double spread in landscape', () => {
    const size = computeBookSize(1480, 924, 0.707);
    expect(size.portrait).toBe(false);
    expect(size.pageWidth * 2).toBeLessThanOrEqual(1480 - 80);
    expect(size.pageHeight).toBeLessThanOrEqual(924 - 88);
  });

  it('shows a single page in portrait', () => {
    const size = computeBookSize(924, 1480, 0.707);
    expect(size.portrait).toBe(true);
    expect(size.pageWidth).toBeGreaterThan(700);
  });
});

describe('visiblePages', () => {
  it('follows the cover-first spread layout in landscape', () => {
    expect(visiblePages(0, 10, false)).toEqual({ first: 1, last: 1 });
    expect(visiblePages(1, 10, false)).toEqual({ first: 2, last: 3 });
    expect(visiblePages(2, 10, false)).toEqual({ first: 2, last: 3 });
    expect(visiblePages(9, 10, false)).toEqual({ first: 10, last: 10 });
  });

  it('is a single page in portrait', () => {
    expect(visiblePages(4, 10, true)).toEqual({ first: 5, last: 5 });
  });
});

describe('page stacks', () => {
  it('moves thickness from the unread to the read side', () => {
    const start = stackWidths(1, 1, 300);
    const middle = stackWidths(150, 151, 300);
    const end = stackWidths(300, 300, 300);
    expect(start.left).toBe(0);
    expect(start.right).toBeCloseTo(maxStackWidth(300));
    expect(middle.left).toBeCloseTo(middle.right, 0);
    expect(end.right).toBe(0);
    expect(end.left).toBeCloseTo(maxStackWidth(300));
  });

  it('scales thickness with the page count within limits', () => {
    expect(maxStackWidth(10)).toBeLessThan(maxStackWidth(500));
    expect(maxStackWidth(1)).toBeGreaterThanOrEqual(4);
    expect(maxStackWidth(100000)).toBeLessThanOrEqual(24);
  });
});

describe('bookState and visibleSpan', () => {
  const bounds = { left: 100, width: 1200, pageWidth: 600 };

  it('detects a closed book at front and back', () => {
    expect(bookState(1, 1, 10, false)).toBe('closed-front');
    expect(bookState(10, 10, 10, false)).toBe('closed-back');
    expect(bookState(2, 3, 10, false)).toBe('open');
    expect(bookState(1, 1, 10, true)).toBe('open');
  });

  it('limits the visible paper to the shown pages', () => {
    expect(visibleSpan(bounds, 'closed-front', false)).toEqual({ left: 700, right: 1300 });
    expect(visibleSpan(bounds, 'closed-back', false)).toEqual({ left: 100, right: 700 });
    expect(visibleSpan(bounds, 'open', false)).toEqual({ left: 100, right: 1300 });
    expect(visibleSpan(bounds, 'open', true)).toEqual({ left: 700, right: 1300 });
  });
});
