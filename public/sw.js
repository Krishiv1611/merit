// Keeps the stage in the browser, for when there is no internet at all. The network always comes first,
// so nobody sees an old page while there is a newer one.
const NAME = "merit-stage", PAGES = ["/", "/rehearse"];
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname === "/mcp") return;
  event.respondWith((async () => {
    const kept = await caches.open(NAME);
    try {
      const fresh = await fetch(request);
      if (fresh.ok && (request.mode !== "navigate" || PAGES.includes(url.pathname))) await kept.put(request.mode === "navigate" ? url.pathname : request, fresh.clone());
      return fresh;
    } catch (error) {
      const old = await kept.match(request.mode === "navigate" && PAGES.includes(url.pathname) ? url.pathname : request, { ignoreVary: true });
      if (old) return old;
      throw error;
    }
  })());
});
