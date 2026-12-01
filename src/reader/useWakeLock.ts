import { useCallback, useEffect, useRef, useState } from 'react';

const STORAGE_KEY = 'folio.wakeLock';

function readPreference(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'on';
  } catch {
    return false;
  }
}

export interface WakeLockState {
  /** The browser offers the Screen Wake Lock API (needs HTTPS). */
  supported: boolean;
  /** The user switched "always on" on (stored for all books). */
  enabled: boolean;
  /** The screen lock is currently held. */
  active: boolean;
  /** Last request was refused, e.g. by the battery saver. */
  failed: boolean;
  toggle: () => void;
  /** Switch off (e.g. by the falling-asleep protection). */
  disable: () => void;
}

/**
 * Keeps the display on while reading if enabled. The browser releases the lock
 * whenever the app is hidden, so it is requested again on return. When
 * disabled, the system's display timeout applies.
 */
export function useWakeLock(): WakeLockState {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [enabled, setEnabled] = useState(readPreference);
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);
  const sentinel = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!supported || !enabled) return;
    let disposed = false;

    const acquire = async () => {
      if (document.visibilityState !== 'visible' || sentinel.current) return;
      try {
        const lock = await navigator.wakeLock.request('screen');
        if (disposed) {
          void lock.release();
          return;
        }
        sentinel.current = lock;
        setActive(true);
        setFailed(false);
        lock.addEventListener('release', () => {
          if (sentinel.current === lock) sentinel.current = null;
          setActive(false);
        });
      } catch {
        if (!disposed) setFailed(true);
      }
    };

    const onVisibility = () => void acquire();
    void acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      const lock = sentinel.current;
      sentinel.current = null;
      setActive(false);
      void lock?.release();
    };
  }, [supported, enabled]);

  const set = useCallback((next: (prev: boolean) => boolean) => {
    setEnabled((prev) => {
      const value = next(prev);
      try {
        localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
      } catch {
        // Preference is optional.
      }
      return value;
    });
    setFailed(false);
  }, []);
  const toggle = useCallback(() => set((prev) => !prev), [set]);
  const disable = useCallback(() => set(() => false), [set]);

  return { supported, enabled, active, failed, toggle, disable };
}
