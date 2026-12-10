const CACHE_NAME = "ledgerly-shell-v37";
const SHARE_CACHE = "ledgerly-share-v1";
const SHARE_IMAGE_KEY = "/__shared-balance-image";
const SHARE_TEXT_KEY = "/__shared-balance-text";
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/balance-parse.js",
  "/receipt-parse.js",
  "/fee-rules.js",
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

// Only the app itself is kept as the offline page: opening the Terms or
// Privacy page must not replace it.
function isAppPage(url) {
  return url.pathname === "/" || url.pathname === "/index.html";
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const appPage = isAppPage(new URL(request.url));
  try {
    const response = await fetch(request);
    if (response.ok && appPage && !response.redirected) cache.put("/index.html", response.clone());
    return response;
  } catch (_) {
    const cached = await cache.match(appPage ? "/index.html" : request);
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

async function handleShareTarget(request) {
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    let savedImage = false;
    for (const value of form.values()) {
      if (
        value &&
        typeof value === "object" &&
        typeof value.arrayBuffer === "function" &&
        /^image\//.test(value.type || "")
      ) {
        await cache.put(SHARE_IMAGE_KEY, new Response(value, {
          headers: { "Content-Type": value.type || "image/png" }
        }));
        savedImage = true;
        break;
      }
    }
    const text = [form.get("text"), form.get("title"), form.get("url")]
      .filter(value => typeof value === "string" && value.trim())
      .join("\n");
    if (text) {
      await cache.put(SHARE_TEXT_KEY, new Response(text, {
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      }));
    }
    const target = savedImage || text ? "/?share=1" : "/?share=empty";
    return Response.redirect(new URL(target, self.location.origin).href, 303);
  } catch {
    return Response.redirect(new URL("/?share=error", self.location.origin).href, 303);
  }
}

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (event.request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(handleShareTarget(event.request));
    return;
  }

  if (event.request.method !== "GET") return;

  // The OCR engine is several megabytes. Let the browser's HTTP cache keep it
  // instead of filling the offline shell cache with files that need the network
  // to sync anyway.
  if (url.pathname.startsWith("/vendor/tesseract/")) return;

  if (url.pathname.startsWith("/api/")) {
    // The header lets the app tell "no connection" apart from a server error,
    // so it can save new transactions on the phone and sync them later.
    event.respondWith(fetch(event.request).catch(() => new Response(
      JSON.stringify({ error: "Ledgerly is offline. Reconnect to sync changes." }),
      { status: 503, headers: { "Content-Type": "application/json", "X-Ledgerly-Offline": "1" } }
    )));
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith(networkFirst(event.request));
    return;
  }

  event.respondWith(staleWhileRevalidate(event.request));
});
