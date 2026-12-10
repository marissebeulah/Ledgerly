#!/usr/bin/env node
// Runs Ledgerly the way Netlify hosts it, on this computer: the two functions
// in netlify/functions (api.mjs for /api/* and /share-target, nightly.mjs on a
// schedule) with their databases on the stand-in Turso server
// (scripts/lib/turso-stand-in.mjs), behind a small stand-in for Netlify's CDN
// that serves public/ with the headers in public/_headers. So the whole app
// runs on the Turso protocol code it uses in production.
// Then: the smoke test, signed-in flows, static files and the nightly backup.
//
//   npm run test:hosted
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { serve } from "@hono/node-server";
import { D1Database } from "../src/platform/d1.js";
import { HranaEngine } from "../src/platform/hrana.js";
import { runSqlFile } from "./lib/db.mjs";
import { startStandIn } from "./lib/turso-stand-in.mjs";

// Child processes run without blocking: this process also serves the
// stand-in databases and the app they talk to.
const run = promisify(execFile);

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}

// public/_headers, read the way Netlify reads it: a path line (exact, or
// ending in /* for everything under it) followed by indented "Name: value"
// lines. Every matching rule applies.
function parseHeaders(text) {
  const rules = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push({ path: line.trim(), headers: [] });
    else {
      const at = line.indexOf(":");
      rules.at(-1).headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()]);
    }
  }
  return rules;
}
function matches(rulePath, pathname) {
  return rulePath.endsWith("/*") ? pathname.startsWith(rulePath.slice(0, -1)) : rulePath === pathname;
}

const TYPES = {
  ".html": "text/html; charset=UTF-8", ".js": "application/javascript", ".css": "text/css; charset=UTF-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".wasm": "application/wasm", ".gz": "application/octet-stream",
  ".txt": "text/plain; charset=UTF-8", ".md": "text/markdown; charset=UTF-8"
};

const dir = mkdtempSync(join(tmpdir(), "ledgerly-hosted-test-"));
const mainFile = join(dir, "main.db");
const backupFile = join(dir, "backups.db");
new DatabaseSync(mainFile).close();
new DatabaseSync(backupFile).close();
const mainServer = await startStandIn(mainFile, "main-token");
const backupServer = await startStandIn(backupFile, "backup-token");
const mainUrl = `http://127.0.0.1:${mainServer.address().port}`;
const backupUrl = `http://127.0.0.1:${backupServer.address().port}`;
let appServer;

try {
  // The migrations, through the script and the Turso protocol.
  const { stdout: migrateOutput } = await run(process.execPath, ["scripts/db-migrate.mjs"], {
    env: { ...process.env, LEDGERLY_DB_URL: mainUrl, LEDGERLY_DB_TOKEN: "main-token" }
  });
  const migrationCount = readdirSync("migrations").filter(name => /^\d+_.*\.sql$/.test(name)).length;
  check("npm run db:migrate applies every migration over the Turso protocol", migrateOutput.includes(`${migrationCount} migration(s) applied`), migrateOutput);
  await runSqlFile(new D1Database(new HranaEngine(mainUrl, "main-token")), readFileSync("seed/demo.sql", "utf8"));

  // The site's environment variables, as Netlify gives them to functions.
  Object.assign(process.env, {
    LEDGERLY_DB_URL: mainUrl, LEDGERLY_DB_TOKEN: "main-token",
    BACKUP_DB_URL: backupUrl, BACKUP_DB_TOKEN: "backup-token",
    PRODUCTION: "0", EMAIL_DEV_LOG: "1"
  });
  const api = await import("../netlify/functions/api.mjs");
  const nightly = await import("../netlify/functions/nightly.mjs");
  check("the API function answers /api/* and /share-target",
    JSON.stringify(api.config?.path) === JSON.stringify(["/api/*", "/share-target"]), JSON.stringify(api.config));
  check("the nightly function runs at 18:00 UTC", nightly.config?.schedule === "0 18 * * *", JSON.stringify(nightly.config));

  // The CDN stand-in: the function for its paths, else a file from public/.
  const headerRules = parseHeaders(readFileSync("public/_headers", "utf8"));
  const publicDir = normalize(join(process.cwd(), "public"));
  const ips = [];
  async function netlify(request, ip) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/api/") || pathname === "/share-target") {
      ips.push(ip);
      return api.default(request, { ip });
    }
    const candidates = pathname === "/" ? ["index.html"] : [pathname.slice(1), `${pathname.slice(1)}.html`];
    const file = candidates
      .map(name => normalize(join(publicDir, decodeURIComponent(name))))
      .find(path => path.startsWith(publicDir + "\\") || path.startsWith(publicDir + "/") ? existsSync(path) && statSync(path).isFile() : false);
    if (!file || /[\\/]_headers$/.test(file)) return new Response("Not Found", { status: 404 });
    const headers = new Headers({ "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "public, max-age=0, must-revalidate" });
    let cacheSet = false;
    for (const rule of headerRules.filter(rule => matches(rule.path, pathname))) {
      for (const [name, value] of rule.headers) {
        if (name.toLowerCase() === "cache-control" && !cacheSet) { headers.set(name, value); cacheSet = true; }
        else if (headers.has(name) && name.toLowerCase() !== "content-type") headers.set(name, `${headers.get(name)}, ${value}`);
        else headers.set(name, value);
      }
    }
    return new Response(request.method === "HEAD" ? null : readFileSync(file), { headers });
  }
  let listening;
  const ready = new Promise(resolve => { listening = resolve; });
  appServer = serve({
    fetch: (request, bindings) => netlify(request, bindings.incoming.socket.remoteAddress),
    port: 0,
    hostname: "127.0.0.1"
  }, info => listening(info.port));
  const base = `http://127.0.0.1:${await ready}`;

  // The smoke test also checks that files and the API send the same
  // security headers, so public/_headers stays in step with src/app.js.
  const smoke = await run(process.execPath, ["scripts/smoke-test.mjs", base])
    .then(result => result.stdout, error => String(error.stdout || error.message));
  const summary = smoke.match(/(\d+)\/(\d+) checks passed/);
  check("smoke test passes against the Netlify layout", summary && summary[1] === summary[2], smoke.split("\n").filter(line => line.startsWith("FAIL")).join("; "));

  // Signed-in flows.
  let cookie = "";
  async function call(path, body) {
    const response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", cookie },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    const text = await response.text();
    try {
      return { status: response.status, body: JSON.parse(text), text };
    } catch {
      return { status: response.status, body: null, text };
    }
  }
  const login = await call("/api/auth/login", { email: "cashier@ledgerly.local", password: "Ledgerly123!" });
  check("the demo account signs in", login.status === 200 && login.body?.email === "cashier@ledgerly.local", login.text.slice(0, 200));
  check("the function gets the caller's address from Netlify", ips.length > 0 && ips.every(ip => ip && ip !== "unknown"), JSON.stringify(ips.slice(0, 3)));
  const shift = await call("/api/shifts/open", { openingCash: 5000 });
  check("a shift opens", shift.status === 201 && shift.body?.shift?.openingCashCents === 500000, shift.text.slice(0, 200));
  const tx = await call("/api/transactions", { type: "in", wallet: "gcash", mobile: "09171234567", amount: 1000, fee: 10, customerName: "Test" });
  check("a cash-in is recorded", tx.status === 201 && /^INP-/.test(tx.body?.reference || ""), tx.text.slice(0, 200));
  const voided = await call(`/api/transactions/${tx.body?.reference}/void`, { reason: "test void" });
  check("it can be voided (a batch)", voided.status === 200 && Boolean(voided.body?.voided_at), voided.text.slice(0, 200));
  const list = await call("/api/transactions");
  check("records list", list.status === 200 && Array.isArray(list.body?.transactions) && list.body.transactions.length >= 1, list.text.slice(0, 200));
  const csv = await call("/api/export?from=2020-01-01&to=2099-12-31&wallet=all");
  check("CSV export downloads", csv.status === 200 && csv.text.startsWith("Reference,") && csv.text.includes("test void"), csv.text.slice(0, 120));
  const wrong = await call("/api/auth/login", { email: "cashier@ledgerly.local", password: "wrong-password" });
  check("a wrong password is refused", wrong.status === 401 || wrong.status === 400, String(wrong.status));
  const share = await fetch(`${base}/share-target`, { method: "POST", body: new FormData() });
  check("/share-target explains the one-time step", share.status === 200 && (await share.text()).includes("Open Ledgerly first"));

  // Static files, with the headers from public/_headers.
  const terms = await fetch(`${base}/terms`);
  check("/terms serves terms.html, not cached", terms.status === 200 && (await terms.text()).includes("Terms of Service") && terms.headers.get("cache-control") === "no-store");
  const page = await fetch(`${base}/`);
  check("the home page is not cached", page.headers.get("cache-control") === "no-store");
  const worker = await fetch(`${base}/service-worker.js`);
  check("the service worker is revalidated", worker.headers.get("cache-control") === "no-cache");
  const vendor = await fetch(`${base}/vendor/jsQR.js`);
  check("vendor files are cached for a week", vendor.headers.get("cache-control") === "public, max-age=604800");
  const lang = await fetch(`${base}/vendor/tesseract/lang/eng.traineddata.gz`, { method: "HEAD" });
  check("the screenshot reader's language file is sent as gzip data", lang.headers.get("content-type") === "application/gzip", lang.headers.get("content-type"));
  const manifest = await fetch(`${base}/manifest.webmanifest`);
  check("the manifest has its content type", manifest.headers.get("content-type") === "application/manifest+json", manifest.headers.get("content-type"));
  const csp = [page, vendor, manifest].map(response => response.headers.get("content-security-policy"));
  check("each security header is set once", csp.every(value => value && !value.includes("default-src 'self', ")), csp[0]);

  // The nightly job, into the backup database.
  await nightly.default(new Request("http://localhost/", { method: "POST", body: JSON.stringify({ next_run: new Date().toISOString() }) }));
  const backups = new DatabaseSync(backupFile, { readOnly: true });
  const backup = backups.prepare("SELECT day, rows FROM backup_parts WHERE part = 0").get();
  backups.close();
  check("the nightly job writes a backup", backup && backup.rows > 0, JSON.stringify(backup));
} finally {
  appServer?.close();
  mainServer.close();
  backupServer.close();
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold the files */ }
}

console.log(`\n${passed}/${passed + failed} hosted checks passed`);
process.exit(failed ? 1 : 0);
