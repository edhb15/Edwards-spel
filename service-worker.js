// Edwards och Johns spel — GitHub Pages-safe PWA service worker.
const SCOPE_URL = self.registration.scope;
const CACHE_PREFIX = "eoj-pwa-";
const CACHE_NAME = CACHE_PREFIX + "v6"; // v6: code is fetched network-first (v4/v5 kept old JS forever)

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

// Only whole, normal answers from this site are saved (not errors, redirects or parts of a video).
function save(event, cache, request, response) {
  if (response.status !== 200 || response.type !== "basic") return;
  const done = cache.put(request, response.clone()).catch(() => {});
  try { event.waitUntil(done); } catch { /* the event is already over: the copy is still saved */ }
}
const offline = text => new Response(text, {
  status: 503,
  headers: { "Content-Type": "text/plain; charset=utf-8" }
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
  // Videos are streamed in parts (206 answers), which cannot be saved: let the browser handle them.
  if (request.headers.has("range") || request.destination === "video" || request.destination === "audio") return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        // Only the app's own pages are kept for offline use (not games or other pages someone opens).
        const page = url.pathname.slice(new URL(SCOPE_URL).pathname.length);
        if (["", "index.html", "app.html"].includes(page)) {
          save(event, cache, new URL(page || "index.html", SCOPE_URL).href, response);
        }
        return response;
      } catch {
        return (await cache.match(request)) ||
          (await cache.match(new URL("app.html", SCOPE_URL).href)) ||
          (await cache.match(new URL("index.html", SCOPE_URL).href)) ||
          offline("Sidan är inte tillgänglig offline.");
      }
    })());
    return;
  }

  // Code (JS, CSS, JSON) is asked for from the network first, so a new version of the site is used right away
  // (the browser's own HTTP cache still makes this fast); the saved copy is used when offline.
  // Pictures, sounds, fonts and the big 3D libraries rarely change: the saved copy is used at once and
  // updated in the background for next time.
  const code = /\.(m?js|css|json|html?)$/i.test(url.pathname) && !/\.min\.js$/i.test(url.pathname);
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (code) {
      try {
        const response = await fetch(request);
        save(event, cache, request, response);
        return response;
      } catch {
        return (await cache.match(request)) || offline("Filen är inte tillgänglig offline.");
      }
    }
    const cached = await cache.match(request);
    const fresh = fetch(request).then(response => {
      save(event, cache, request, response);
      return response;
    });
    if (cached) {
      event.waitUntil(fresh.catch(() => {}));
      return cached;
    }
    try {
      return await fresh;
    } catch {
      return offline("Filen är inte tillgänglig offline.");
    }
  })());
});
