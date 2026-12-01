import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Dragging a range slider: shows the dragged value while moving and commits it when the
 * gesture ends. Touch devices do not always deliver the release (pointerup) to the slider,
 * so several signals end the gesture: the native "change" event, pointer/touch end or cancel,
 * leaving the slider – and optionally a short pause in the movement (`idleMs`).
 */
export function useScrub(onCommit: (value: number) => void, idleMs?: number) {
  const [value, setValue] = useState<number | null>(null);
  const pending = useRef<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  const commit = useCallback(() => {
    window.clearTimeout(timer.current);
    const v = pending.current;
    pending.current = null;
    setValue(null);
    if (v !== null) commitRef.current(v);
  }, []);

  const change = useCallback(
    (v: number) => {
      pending.current = v;
      setValue(v);
      if (idleMs) {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(commit, idleMs);
      }
    },
    [commit, idleMs],
  );

  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The native change event fires when a range input is released.
  const nodeRef = useRef<HTMLInputElement | null>(null);
  const ref = useCallback(
    (node: HTMLInputElement | null) => {
      nodeRef.current?.removeEventListener('change', commit);
      nodeRef.current = node;
      node?.addEventListener('change', commit);
    },
    [commit],
  );

  return {
    /** The dragged value, or null when not dragging. */
    value,
    ref,
    change,
    endHandlers: { onPointerUp: commit, onPointerCancel: commit, onTouchEnd: commit, onTouchCancel: commit, onBlur: commit, onKeyUp: commit },
  };
}
