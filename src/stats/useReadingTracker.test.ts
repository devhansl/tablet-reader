import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useReadingTracker } from './useReadingTracker';

const record = vi.hoisted(() => vi.fn(async (_bookId: string, _ms: number, _pages: number) => {}));
vi.mock('./readingRepository', () => ({ recordReading: record }));

describe('useReadingTracker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    record.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('records active time and distinct pages on unmount', () => {
    const { rerender, unmount } = renderHook(({ pages }) => useReadingTracker('b', pages), { initialProps: { pages: [1] } });
    vi.advanceTimersByTime(20_000);
    rerender({ pages: [2, 3] });
    rerender({ pages: [1] }); // already seen
    vi.advanceTimersByTime(5_000);
    unmount();

    const totals = record.mock.calls.reduce((acc, [, ms, pages]) => ({ ms: acc.ms + ms, pages: acc.pages + pages }), { ms: 0, pages: 0 });
    expect(totals.pages).toBe(3);
    expect(totals.ms).toBeGreaterThanOrEqual(24_000);
    expect(totals.ms).toBeLessThanOrEqual(26_000);
  });

  it('keeps counting without touching while the book is open (reading a long page)', () => {
    const { result, unmount } = renderHook(() => useReadingTracker('b', [1]));
    act(() => vi.advanceTimersByTime(10 * 60_000));
    expect(result.current).toBeGreaterThanOrEqual(9.9 * 60_000);
    unmount();
    const ms = record.mock.calls.reduce((sum, [, t]) => sum + t, 0);
    expect(ms).toBeGreaterThanOrEqual(9.9 * 60_000);
  });

  it('stops counting while the app is in the background', () => {
    const { result } = renderHook(() => useReadingTracker('b', [1]));
    act(() => vi.advanceTimersByTime(10_000));
    const before = result.current;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    act(() => vi.advanceTimersByTime(5 * 60_000));
    expect(result.current - before).toBeLessThan(6_000);
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });

  it('flushes periodically while reading', () => {
    renderHook(() => useReadingTracker('b', [1]));
    vi.advanceTimersByTime(31_000);
    expect(record).toHaveBeenCalled();
  });
});
