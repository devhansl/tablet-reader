import { afterEach, describe, expect, it, vi } from 'vitest';
import { SHARE_CACHE, takeSharedFiles } from './sharedFiles';

function fakeCaches(entries: Array<[string, Blob, string]>) {
  const store = new Map(entries.map(([url, blob, name]) => [url, { blob, name }]));
  let exists = entries.length > 0;
  const cache = {
    keys: async () => [...store.keys()].map((url) => ({ url })),
    match: async (req: { url: string }) => {
      const e = store.get(req.url);
      return e ? { headers: new Headers({ 'X-File-Name': encodeURIComponent(e.name) }), blob: async () => e.blob } : undefined;
    },
    delete: async (req: { url: string }) => store.delete(req.url),
  };
  const caches = {
    has: async (name: string) => name === SHARE_CACHE && exists,
    open: async () => cache,
    delete: vi.fn(async () => {
      exists = false;
      return true;
    }),
  };
  vi.stubGlobal('caches', caches);
  return { store, caches };
}

afterEach(() => vi.unstubAllGlobals());

describe('takeSharedFiles', () => {
  it('hands out shared PDFs once, with their names', async () => {
    const { store } = fakeCaches([
      ['a', new Blob(['%PDF-1'], { type: 'application/pdf' }), 'Der Mensch und seine Symbole.pdf'],
      ['b', new Blob(['%PDF-2'], { type: 'application/pdf' }), 'Roman.pdf'],
    ]);
    const [first, second] = await Promise.all([takeSharedFiles(), takeSharedFiles()]);
    expect(first.map((f) => f.name)).toEqual(['Der Mensch und seine Symbole.pdf', 'Roman.pdf']);
    expect(second).toBe(first); // concurrent callers share one result – no double import
    expect(first[0]!.type).toBe('application/pdf');
    expect(store.size).toBe(0);
    expect(await takeSharedFiles()).toEqual([]);
  });

  it('returns nothing when nothing was shared or caches are unavailable', async () => {
    fakeCaches([]);
    expect(await takeSharedFiles()).toEqual([]);
    vi.unstubAllGlobals();
    vi.stubGlobal('caches', undefined);
    expect(await takeSharedFiles()).toEqual([]);
  });
});
