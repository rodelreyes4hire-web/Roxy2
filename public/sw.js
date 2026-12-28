// Lightweight offline shell & static asset Service Worker for Roxpresso POS.
// Strictly bypasses all server functions, API routes, and non-GET requests so auth and live mutations are never cached.

const CACHE_NAME = "roxpresso-pos-shell-v1";
const PRECACHE_URLS = ["/", "/staff", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept server function calls, API endpoints, or dev HMR endpoints.
  if (
    url.pathname.startsWith("/_serverFn") ||
    url.pathname.startsWith("/api/") ||
    url.pathname.includes("__vite") ||
    url.pathname.includes("@vite")
  ) {
    return;
  }

  const isNavigation = req.mode === "navigate";
  const isStaticAsset =
    /\.(?:js|css|svg|png|jpg|jpeg|webp|ico|woff2?)$/i.test(url.pathname) ||
    url.pathname.startsWith("/assets/");

  if (!isNavigation && !isStaticAsset) return;

  event.respondWith(
    fetch(req)
      .then((response) => {
        if (response && response.ok && response.type === "basic") {
          const clone = response.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(req, clone))
            .catch(() => undefined);
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (isNavigation) {
          const shell = await caches.match("/staff");
          if (shell) return shell;
          const root = await caches.match("/");
          if (root) return root;
        }
        return new Response("Offline", { status: 503, statusText: "Offline" });
      }),
  );
});
