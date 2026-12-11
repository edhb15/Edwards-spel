// Edwards och Johns spel — GitHub Pages-safe PWA service worker.
const SCOPE_URL = self.registration.scope;
const CACHE_PREFIX = "eoj-pwa-";
const CACHE_NAME = CACHE_PREFIX + "v5";

const APP_FILES = [
  "./",
  "index.html",
  "app.html",
  "manifest.json",
  "icons/icon.svg",
  "css/style.css",
  "js/config.js",
  "js/data.js",
  "js/core.js",
  "js/world.js",
  "js/features.js",
  "js/aifactory.js",
  "js/main.js"
].map(path => new URL(path, SCOPE_URL).href);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names
        .filter(name => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
        .map(name => caches.delete(name))
    );
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE_URL)) return;

  // Leave API and query-string requests to the network.
  if (url.search || url.pathname.includes("/rest/") || url.pathname.includes("/auth/")) return;
  // Spelfabriken's list and games change all the time; the admin page should always be fresh.
  if (url.pathname.includes("/ai-games/") || url.pathname.endsWith("/admin.html") || url.pathname.endsWith("/js/admin.js")) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    if (request.mode === "navigate") {
      try {
        const response = await fetch(request);
        // Only the app's own pages are kept for offline use (not games or other pages someone opens).
        const page = url.pathname.slice(new URL(SCOPE_URL).pathname.length);
        if (response.ok && ["", "index.html", "app.html"].includes(page)) {
          await cache.put(new URL(page || "index.html", SCOPE_URL).href, response.clone());
        }
        return response;
      } catch {
        return (await cache.match(request)) ||
          (await cache.match(new URL("app.html", SCOPE_URL).href)) ||
          (await cache.match(new URL("index.html", SCOPE_URL).href)) ||
          new Response("Sidan är inte tillgänglig offline.", {
            status: 503,
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
      }
    }

    const cached = await cache.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && response.type === "basic") {
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return new Response("Filen är inte tillgänglig offline.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
