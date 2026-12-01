// Receives PDFs shared to Liesl from other apps (Android "Teilen" menu, see share_target in
// the web app manifest). The files are parked in a cache and the app imports them on start.
const SHARE_CACHE = 'liesl-shared';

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

// Cross-origin isolation: the app page is delivered with COOP/COEP headers, which lets the
// speech synthesis use several processor cores (SharedArrayBuffer). GitHub Pages cannot set
// headers itself. Everything the app loads comes from its own origin, so nothing is blocked.
// The first visit runs without isolation (single core) until the service worker takes over.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  event.respondWith(
    (async () => {
      const shell = new URL('index.html', self.registration.scope).href;
      let response = await caches.match(shell, { ignoreSearch: true });
      if (!response) {
        try {
          response = await fetch(event.request);
        } catch {
          return Response.error();
        }
      }
      const headers = new Headers(response.headers);
      headers.set('Cross-Origin-Opener-Policy', 'same-origin');
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
      // Deep links on GitHub Pages come back as 404 with the app inside (404.html).
      return new Response(response.body, { status: response.status === 404 ? 200 : response.status, statusText: 'OK', headers });
    })(),
  );
});

// Worker scripts fetched in the isolated page carry matching headers as well.
self.addEventListener('fetch', (event) => {
  const destination = event.request.destination;
  if (event.request.method !== 'GET' || (destination !== 'worker' && destination !== 'sharedworker')) return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(
    (async () => {
      const response = (await caches.match(event.request, { ignoreSearch: true })) || (await fetch(event.request));
      const headers = new Headers(response.headers);
      headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
      headers.set('Cross-Origin-Resource-Policy', 'same-origin');
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    })(),
  );
});
