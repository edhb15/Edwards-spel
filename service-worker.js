
importScripts("/libs/jszip.min.js");

const CACHE_PREFIX = "my-app-version-";
const META_CACHE = "my-app-metadata";
const ACTIVE_KEY = "/__active_version__";

const INITIAL_VERSION = "1.0.0";

const INITIAL_FILES = [
  "/",
  "/index.html",
  "/manifest.json",
  "/css/style.css",
  "/js/script.js"
];

const MIME_TYPES = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  svg: "image/svg+xml",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  txt: "text/plain",
  xml: "application/xml",
  pdf: "application/pdf"
};

function versionCache(version) {
  return CACHE_PREFIX + version;
}

async function getActiveVersion() {
  const cache = await caches.open(META_CACHE);
  const response = await cache.match(ACTIVE_KEY);

  return response
    ? response.text()
    : null;
}

async function setActiveVersion(version) {
  const cache = await caches.open(META_CACHE);

  await cache.put(
    ACTIVE_KEY,
    new Response(version)
  );
}

async function getVersionInfo() {
  const response = await fetch("/version.json", {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error("Version check failed");
  }

  return response.json();
}

// Initial installation
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(
      versionCache(INITIAL_VERSION)
    );

    await cache.addAll(INITIAL_FILES);

    await setActiveVersion(INITIAL_VERSION);

    await self.skipWaiting();
  })());
});

// Activation
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await self.clients.claim();
  })());
});

// Download and install ZIP update
async function checkForUpdates() {
  try {
    const info = await getVersionInfo();

    if (
      typeof info.version !== "string" ||
      !/^[a-zA-Z0-9._-]{1,50}$/.test(info.version) ||
      typeof info.archive !== "string"
    ) {
      throw new Error("Invalid update information");
    }

    const currentVersion = await getActiveVersion();

    if (info.version === currentVersion) {
      return {
        updated: false,
        version: currentVersion
      };
    }

    const archiveURL = new URL(
      info.archive,
      self.location.origin
    );

    // Only allow ZIP archives hosted on this origin
    if (
      archiveURL.origin !== self.location.origin ||
      !archiveURL.pathname.toLowerCase().endsWith(".zip")
    ) {
      throw new Error("Invalid archive URL");
    }

    // Download ZIP
    const response = await fetch(archiveURL.href, {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Could not download update");
    }

    const zipData = await response.arrayBuffer();

    // Extract ZIP using JSZip
    const zip = await JSZip.loadAsync(zipData, {
      checkCRC32: true
    });

    const newCacheName = versionCache(info.version);

    // Remove any incomplete copy of this version
    await caches.delete(newCacheName);

    const newCache = await caches.open(newCacheName);

    let fileCount = 0;

    try {
      for (const [filename, file] of Object.entries(zip.files)) {
        if (file.dir) continue;

        // Only accept safe relative paths
        if (
          filename.startsWith("/") ||
          filename.includes("\\") ||
          filename.split("/").some(part =>
            part === ".." || part === "." || part === ""
          )
        ) {
          throw new Error("Unsafe ZIP path: " + filename);
        }

        // Do not replace the service worker or its ZIP library
        if (
          filename === "service-worker.js" ||
          filename === "libs/jszip.min.js"
        ) {
          throw new Error("Protected file in update archive");
        }

        const blob = await file.async("blob");

        const extension = filename.split(".").pop().toLowerCase();

        const contentType =
          MIME_TYPES[extension] || "application/octet-stream";

        const fileURL = new URL(
          "/" + filename,
          self.location.origin
        );

        await newCache.put(
          fileURL.href,
          new Response(blob, {
            headers: {
              "Content-Type": contentType
            }
          })
        );

        fileCount++;
      }

      if (!fileCount) {
        throw new Error("ZIP archive is empty");
      }

      // Make sure the new version contains an entry page
      if (!(await newCache.match("/index.html"))) {
        throw new Error("ZIP is missing index.html");
      }

      // Root URL should serve the new index
      await newCache.put(
        "/",
        await newCache.match("/index.html")
      );

      // ATOMIC SWITCH:
      // Only switch after every file is successfully extracted.
      await setActiveVersion(info.version);

      // Inform open pages
      const clients = await self.clients.matchAll({
        type: "window"
      });

      for (const client of clients) {
        client.postMessage({
          type: "UPDATE_READY",
          version: info.version
        });
      }

      // Remove old caches after successful activation
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(name => name.startsWith(CACHE_PREFIX))
          .filter(name => name !== newCacheName)
          .map(name => caches.delete(name))
      );

      return {
        updated: true,
        version: info.version
      };

    } catch (error) {
      // Delete incomplete update
      await caches.delete(newCacheName);
      throw error;
    }

  } catch (error) {
    console.error("Update failed:", error);

    return {
      updated: false,
      error: error.message
    };
  }
}

// Receive update requests from the website
self.addEventListener("message", event => {
  if (event.data?.type === "CHECK_FOR_UPDATES") {
    event.waitUntil(checkForUpdates());
  }
});

// Serve files from the active version
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== self.location.origin) return;

  // Never cache the version check
  if (url.pathname === "/version.json") return;

  event.respondWith((async () => {
    const version = await getActiveVersion();

    if (version) {
      const cache = await caches.open(
        versionCache(version)
      );

      const cached = await cache.match(event.request);

      if (cached) return cached;
    }

    // Network fallback
    try {
      return await fetch(event.request);
    } catch {
      return new Response("This file is unavailable offline.", {
        status: 503,
        headers: {
          "Content-Type": "text/plain"
        }
      });
    }
  })());
});
