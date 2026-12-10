// Serves public/ for local development (npm run dev), as env.ASSETS; on
// Netlify the CDN serves public/ instead. The same URLs as Cloudflare had:
//   /                 -> index.html      /index.html -> 307 to /
//   /terms            -> terms.html      /terms.html -> 307 to /terms
//   /dir/             -> dir/index.html
// with ETags (a 304 when the browser's copy is current) and Cloudflare's
// default "revalidate every time" caching; src/app.js sets longer caching for
// /vendor/ and no-store for pages. Security headers come from src/app.js.
//
// readFile(path) is supplied by the host entry (src/node.js): it
// returns the bytes of public/<path>, or null when there is no such file.

const TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  webmanifest: "application/manifest+json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ico: "image/x-icon",
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  wasm: "application/wasm",
  gz: "application/gzip",
  txt: "text/plain; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  xml: "application/xml"
};

function contentType(path) {
  const extension = path.slice(path.lastIndexOf(".") + 1).toLowerCase();
  return TYPES[extension] || "application/octet-stream";
}

async function etagOf(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", bytes));
  return `"${Array.from(digest.subarray(0, 12), byte => byte.toString(16).padStart(2, "0")).join("")}"`;
}

export function createAssets(readFile) {
  // The files do not change while the server runs: remember what was found.
  const cache = new Map();

  async function load(path) {
    if (cache.has(path)) return cache.get(path);
    let bytes = null;
    try {
      bytes = await readFile(path);
    } catch {
      bytes = null;
    }
    const entry = bytes ? { bytes, etag: await etagOf(bytes), type: contentType(path) } : null;
    cache.set(path, entry);
    return entry;
  }

  function redirect(location) {
    return new Response(null, { status: 307, headers: { Location: location } });
  }

  async function resolve(pathname) {
    if (pathname.endsWith("/")) return { path: `${pathname.slice(1)}index.html` };
    if (pathname.endsWith("/index.html")) return { redirect: pathname.slice(0, -"index.html".length) };
    if (pathname.endsWith(".html")) {
      const clean = pathname.slice(0, -".html".length);
      if (await load(pathname.slice(1))) return { redirect: clean };
      return { path: null };
    }
    if (await load(pathname.slice(1))) return { path: pathname.slice(1) };
    if (await load(`${pathname.slice(1)}.html`)) return { path: `${pathname.slice(1)}.html` };
    if (await load(`${pathname.slice(1)}/index.html`)) return { redirect: `${pathname}/` };
    return { path: null };
  }

  return {
    async fetch(request) {
      const url = new URL(request.url);
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return new Response("Bad Request", { status: 400 });
      }
      // No way out of public/, and no hidden files.
      if (pathname.includes("\\") || pathname.includes("\0") || pathname.split("/").some(part => part === ".." || part.startsWith("."))) {
        return new Response("Not Found", { status: 404 });
      }
      const found = await resolve(pathname);
      if (found.redirect) return redirect(found.redirect + url.search);
      const entry = found.path ? await load(found.path) : null;
      if (!entry) return new Response("Not Found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

      const headers = new Headers({
        "Content-Type": entry.type,
        "Cache-Control": "public, max-age=0, must-revalidate",
        ETag: entry.etag
      });
      const ifNoneMatch = request.headers.get("If-None-Match");
      if (ifNoneMatch && ifNoneMatch.split(",").some(tag => tag.trim().replace(/^W\//, "") === entry.etag)) {
        return new Response(null, { status: 304, headers });
      }
      headers.set("Content-Length", String(entry.bytes.byteLength));
      return new Response(request.method === "HEAD" ? null : entry.bytes, { status: 200, headers });
    }
  };
}
