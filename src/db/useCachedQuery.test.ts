import { describe, expect, it } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useCachedLiveQuery } from './useCachedQuery';

describe('useCachedLiveQuery', () => {
  it('shows the last known result at once while the database is busy, then the fresh one', async () => {
    // A first visit fills the snapshot.
    const first = renderHook(() => useCachedLiveQuery('test-list', async () => ['Roman', 'Atlas']));
    await waitFor(() => expect(first.result.current).toEqual(['Roman', 'Atlas']));
    first.unmount();

    // Storage busy: the query does not answer – the list is there anyway.
    let answer: (v: string[]) => void = () => {};
    const busy = new Promise<string[]>((resolve) => (answer = resolve));
    const second = renderHook(() => useCachedLiveQuery('test-list', () => busy));
    expect(second.result.current).toEqual(['Roman', 'Atlas']);

    answer(['Roman', 'Atlas', 'Neues Buch']);
    await waitFor(() => expect(second.result.current).toEqual(['Roman', 'Atlas', 'Neues Buch']));
  });

  it('survives an app restart via the local snapshot, but not in backups (own prefix)', async () => {
    const hook = renderHook(() => useCachedLiveQuery('test-books', async () => [{ id: 'a' }]));
    await waitFor(() => expect(hook.result.current).toEqual([{ id: 'a' }]));
    expect(JSON.parse(localStorage.getItem('liesl-snapshot.test-books')!)).toEqual([{ id: 'a' }]);
    expect(Object.keys(localStorage).some((k) => k.startsWith('liesl.') && k.includes('snapshot'))).toBe(false);
  });
});
