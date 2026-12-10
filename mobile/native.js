// Ledgerly Android app glue. Only the APK loads this file: mobile/scripts/build-www.mjs
// copies public/ into mobile/www and adds it before app.js. The website never
// sees it, and app.js only uses window.LedgerlyNative when it exists.
//
// The app's pages are served from the phone (https://localhost), so every
// /api/ request is sent to the deployed Ledgerly API instead. Capacitor's
// native HTTP (CapacitorHttp in capacitor.config.json) carries those requests
// and keeps the sign-in cookie on the phone, so the server needs no change.
(function () {
  "use strict";
  const API_BASE = "__API_BASE__";
  const cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;
  const plugins = cap.Plugins || {};

  function apiUrl(path) {
    return API_BASE + path;
  }

  function isApiPath(value) {
    return typeof value === "string" && value.startsWith("/api/");
  }

  // With no connection, answer the way public/service-worker.js does on the
  // website, so app.js saves new records on the phone and syncs them later.
  function offlineResponse() {
    return new Response(
      JSON.stringify({ error: "Ledgerly is offline. Reconnect to sync changes." }),
      { status: 503, headers: { "Content-Type": "application/json", "X-Ledgerly-Offline": "1" } }
    );
  }

  // Relative /api/ calls would otherwise go to the phone itself.
  const appFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    let path = null;
    if (isApiPath(input)) path = input;
    else if (input instanceof URL && input.origin === location.origin && input.pathname.startsWith("/api/")) {
      path = input.pathname + input.search;
    }
    if (path === null) return appFetch(input, init);
    return appFetch(apiUrl(path), init).catch(offlineResponse);
  };

  // The installed APK is the app: no offline service worker, no install prompt.
  if (navigator.serviceWorker) {
    navigator.serviceWorker.register = () => Promise.reject(new Error("Not used in the Android app"));
  }
  const style = document.createElement("style");
  style.textContent = ".install-card, .install-button { display: none !important; }";
  document.head.appendChild(style);

  function openExternal(url) {
    return plugins.AppLauncher.openUrl({ url }).then(result => Boolean(result && result.completed));
  }

  // Saves an API download (CSV or JSON) to the phone and opens the share sheet,
  // so it can go to Files, Drive, Messenger or e-mail.
  async function download(path, fallbackName) {
    const response = await window.fetch(path);
    if (response.status === 401) throw new Error("Sign in again to download.");
    if (!response.ok) throw new Error(`Download failed (${response.status}).`);
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
    const name = (match ? decodeURIComponent(match[1]) : fallbackName).replace(/[^\w.\-]+/g, "_");
    const text = await response.text();
    const saved = await plugins.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" });
    await plugins.Share.share({ title: name, files: [saved.uri], dialogTitle: "Save or send " + name });
  }

  window.LedgerlyNative = {
    // Opens the wallet's own app by its Android package name.
    openWallet(info) {
      return openExternal(info.package).catch(() => false);
    },
    download,
    // Android's print screen (print, or save as PDF); see LedgerlyPrintPlugin.java.
    print(html) {
      const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "Ledgerly";
      return plugins.LedgerlyPrint.print({ html, jobName: title });
    }
  };

  // Links the browser would open itself: Terms and Privacy go to the phone's
  // browser, and download links (such as an admin's store export) are saved.
  document.addEventListener("click", event => {
    const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!anchor) return;
    const url = new URL(anchor.getAttribute("href"), location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname.startsWith("/api/")) {
      event.preventDefault();
      download(url.pathname + url.search, "ledgerly-download").catch(error => {
        if (typeof window.showToast === "function") window.showToast(error.message);
        else alert(error.message);
      });
    } else if (/^\/(terms|privacy)(\.html)?$/.test(url.pathname)) {
      event.preventDefault();
      openExternal(apiUrl(url.pathname.replace(/\.html$/, "")));
    }
  }, true);
})();
