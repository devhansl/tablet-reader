import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useWakeLock } from './useWakeLock';

class FakeSentinel extends EventTarget {
  released = false;
  release = vi.fn(async () => {
    this.released = true;
    this.dispatchEvent(new Event('release'));
  });
}

let request: ReturnType<typeof vi.fn>;
let sentinels: FakeSentinel[];

beforeEach(() => {
  sentinels = [];
  request = vi.fn(async () => {
    const s = new FakeSentinel();
    sentinels.push(s);
    return s;
  });
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request } });
});
afterEach(() => {
  delete (navigator as unknown as Record<string, unknown>).wakeLock;
});

describe('useWakeLock ("Always on")', () => {
  it('is off by default, so the system display timeout applies', () => {
    const { result } = renderHook(() => useWakeLock());
    expect(result.current.supported).toBe(true);
    expect(result.current.enabled).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });

  it('holds a screen lock while enabled and remembers the choice', async () => {
    const { result } = renderHook(() => useWakeLock());
    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(request).toHaveBeenCalledWith('screen');
    expect(localStorage.getItem('folio.wakeLock')).toBe('on');

    act(() => result.current.toggle());
    await waitFor(() => expect(result.current.active).toBe(false));
    expect(sentinels[0]!.release).toHaveBeenCalled();
    expect(localStorage.getItem('folio.wakeLock')).toBe('off');
  });

  it('requests the lock again after the app was in the background', async () => {
    localStorage.setItem('folio.wakeLock', 'on');
    const { result } = renderHook(() => useWakeLock());
    await waitFor(() => expect(result.current.active).toBe(true));

    // The browser releases the lock when the page is hidden …
    await act(() => sentinels[0]!.release());
    expect(result.current.active).toBe(false);
    // … and it is taken again when the page becomes visible.
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(result.current.active).toBe(true));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('reports a refused lock (e.g. battery saver)', async () => {
    request.mockRejectedValueOnce(new Error('NotAllowedError'));
    localStorage.setItem('folio.wakeLock', 'on');
    const { result } = renderHook(() => useWakeLock());
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.active).toBe(false);
  });

  it('is hidden when the browser has no wake lock', () => {
    delete (navigator as unknown as Record<string, unknown>).wakeLock;
    const { result } = renderHook(() => useWakeLock());
    expect(result.current.supported).toBe(false);
  });
});
