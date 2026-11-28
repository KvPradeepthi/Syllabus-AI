const CACHE_VERSION = "v1";
const SHELL_CACHE = `syllabusai-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `syllabusai-static-${CACHE_VERSION}`;
const ACTIVE_CACHES = new Set([SHELL_CACHE, STATIC_CACHE]);

const PRECACHE_URLS = [
  "/",
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];

function shouldBypassRequest(request) {
  if (!request || request.method !== "GET") return true;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return true;
  }

  if (url.origin !== self.location.origin) return true;
  if (url.pathname.startsWith("/api/")) return true;
  if (url.pathname.startsWith("/_next/webpack-hmr")) return true;
  return false;
}

function isImmutableNextAsset(pathname) {
  return pathname.startsWith("/_next/static/");
}

function isStaticAsset(pathname) {
  return (
    isImmutableNextAsset(pathname) ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|css|js)$/i.test(pathname)
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, { cache: "reload" });
            if (response.ok) {
              await cache.put(assetUrl, response);
            }
          } catch {
            // Individual precache failures should not prevent SW installation
          }
        })
      );
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith("syllabusai-") && !ACTIVE_CACHES.has(name))
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (shouldBypassRequest(request)) {
    return;
  }

  const url = new URL(request.url);

  // Navigation requests: network-first so active assets stay fresh, falling back to cached app shell or offline.html
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
            const cache = await caches.open(SHELL_CACHE);
            await cache.put("/", networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const shellCache = await caches.open(SHELL_CACHE);
          const cachedShell = await shellCache.match("/");
          if (cachedShell) return cachedShell;

          const offlinePage = await shellCache.match("/offline.html");
          if (offlinePage) return offlinePage;

          return new Response("Offline — SyllabusAI could not reach the network.", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/plain; charset=utf-8" },
          });
        }
      })()
    );
    return;
  }

  // Immutable hashed Next.js static chunks: cache-first
  if (isImmutableNextAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;

        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
          await cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })()
    );
    return;
  }

  // Other same-origin static assets (icons, manifest, fonts): stale-while-revalidate
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then(async (networkResponse) => {
            if (networkResponse && networkResponse.ok && networkResponse.type === "basic") {
              await cache.put(request, networkResponse.clone());
            }
            return networkResponse;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(fetchPromise);
          return cached;
        }

        const fresh = await fetchPromise;
        if (fresh) return fresh;
        return Response.error();
      })()
    );
  }
});
