import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { SLEEP_ANSWER_MS, SLEEP_IDLE_MS, useSleepGuard } from './useSleepGuard';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('useSleepGuard', () => {
  it('asks after 10 minutes without touch and switches off after 30 more seconds', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useSleepGuard(true, onTimeout));
    advance(SLEEP_IDLE_MS - 2_000);
    expect(result.current.asking).toBe(false);
    advance(3_000);
    expect(result.current.asking).toBe(true);
    const start = result.current.secondsLeft;
    expect(start).toBeGreaterThanOrEqual(29);
    advance(10_000);
    expect(result.current.secondsLeft).toBe(start - 10);
    advance(SLEEP_ANSWER_MS);
    expect(onTimeout).toHaveBeenCalledTimes(1);
    expect(result.current.asking).toBe(false);
  });

  it('a touch answers the question and restarts the 10 minutes', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useSleepGuard(true, onTimeout));
    advance(SLEEP_IDLE_MS + 1_000);
    expect(result.current.asking).toBe(true);
    act(() => window.dispatchEvent(new Event('pointerdown')));
    expect(result.current.asking).toBe(false);
    advance(SLEEP_IDLE_MS - 5_000);
    expect(result.current.asking).toBe(false);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('touching while reading keeps it quiet', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useSleepGuard(true, onTimeout));
    for (let i = 0; i < 5; i++) {
      advance(SLEEP_IDLE_MS / 2);
      act(() => window.dispatchEvent(new Event('touchstart')));
    }
    expect(result.current.asking).toBe(false);
  });

  it('does nothing while "Display immer an" is off', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useSleepGuard(false, onTimeout));
    advance(SLEEP_IDLE_MS * 3);
    expect(result.current.asking).toBe(false);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('uses the waiting time chosen in the settings', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useSleepGuard(true, onTimeout, 2 * 60_000));
    advance(2 * 60_000 - 2_000);
    expect(result.current.asking).toBe(false);
    advance(3_000);
    expect(result.current.asking).toBe(true);
  });
});
