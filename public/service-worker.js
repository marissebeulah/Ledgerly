const CACHE_NAME = "ledgerly-shell-v7";
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/manifest.webmanifest",
  "/ledgerly-icon.svg",
  "/fonts/fonts.css",
  "/fonts/inter-latin.woff2",
  "/fonts/inter-latin-ext.woff2",
  "/fonts/plus-jakarta-sans-latin.woff2",
  "/fonts/plus-jakarta-sans-latin-ext.woff2",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon-180.png",
  "/vendor/qrcode.min.js",
  "/vendor/jsQR.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.all(SHELL_ASSETS.map(url => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function offlineResponse(request) {
  if (request.mode === "navigate") {
    return caches.match("/index.html").then(cached => cached || new Response(
      "<!doctype html><title>Ledgerly offline</title><p>Ledgerly is offline. Reconnect to sync changes.</p>",
      { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
    ));
  }
  return new Response("", { status: 504, statusText: "Offline" });
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put("/index.html", response.clone());
    return response;
  } catch (_) {
    const cached = await cache.match("/index.html");
    return cached || offlineResponse(request);
  }
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then(response => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(fetch(event.request).catch(() => new Response(
      JSON.stringify({ error: "Ledgerly is offline. Reconnect to sync changes." }),
      { status: 503, headers: { "Content-Type": "application/json" } }
    )));
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(networkFirst(event.request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event.request));
});
