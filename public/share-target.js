// Receives PDFs shared to readmehard from other apps (Android "Teilen" menu, see share_target in
// the web app manifest). The files are parked in a cache and the app imports them on start.
const SHARE_CACHE = 'folio-shared';

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || !url.pathname.endsWith('/teilen')) return;
  event.respondWith(
    (async () => {
      const target = new URL('./?geteilt', self.registration.scope).href;
      try {
        const data = await event.request.formData();
        const files = data.getAll('pdf').filter((f) => typeof f === 'object' && f.size > 0);
        const cache = await caches.open(SHARE_CACHE);
        const stamp = Date.now();
        await Promise.all(
          files.map((file, i) =>
            cache.put(
              new Request(`${self.registration.scope}__shared/${stamp}-${i}`),
              new Response(file, {
                headers: { 'Content-Type': file.type || 'application/pdf', 'X-File-Name': encodeURIComponent(file.name || 'Dokument.pdf') },
              }),
            ),
          ),
        );
      } catch {
        // Nothing usable was shared – just open the app.
      }
      return Response.redirect(target, 303);
    })(),
  );
});
