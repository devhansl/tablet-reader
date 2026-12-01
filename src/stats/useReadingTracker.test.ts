import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { IDLE_MS, useReadingTracker } from './useReadingTracker';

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

  it('stops counting when the reader is idle', () => {
    const { unmount } = renderHook(() => useReadingTracker('b', [1]));
    vi.advanceTimersByTime(IDLE_MS + 10 * 60_000);
    unmount();
    const ms = record.mock.calls.reduce((sum, [, t]) => sum + t, 0);
    expect(ms).toBeLessThanOrEqual(IDLE_MS + 5_000);
  });

  it('flushes periodically while reading', () => {
    renderHook(() => useReadingTracker('b', [1]));
    vi.advanceTimersByTime(31_000);
    expect(record).toHaveBeenCalled();
  });
});
