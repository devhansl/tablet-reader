/** Must match public/share-target.js. */
export const SHARE_CACHE = 'folio-shared';

let pending: Promise<File[]> | null = null;

/**
 * PDFs shared to readmehard from other apps, parked by the service worker. Each file
 * is handed out once (concurrent callers share the same result).
 */
export function takeSharedFiles(): Promise<File[]> {
  pending ??= collect().finally(() => {
    pending = null;
  });
  return pending;
}

async function collect(): Promise<File[]> {
  if (typeof caches === 'undefined' || !(await caches.has(SHARE_CACHE))) return [];
  const cache = await caches.open(SHARE_CACHE);
  const files: File[] = [];
  for (const request of await cache.keys()) {
    const response = await cache.match(request);
    if (response) {
      const name = decodeURIComponent(response.headers.get('X-File-Name') ?? 'Dokument.pdf');
      const blob = await response.blob();
      files.push(new File([blob], name, { type: blob.type || 'application/pdf' }));
    }
    await cache.delete(request);
  }
  await caches.delete(SHARE_CACHE);
  return files;
}
