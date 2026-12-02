#!/usr/bin/env node
// Read-only post-deploy check: confirms the deployed build serves the app and
// that every authenticated endpoint still rejects anonymous callers. It never
// writes data, so it is safe to run against production after any deploy.
//
//   npm run smoke                          # production URL
//   npm run smoke -- http://127.0.0.1:8787 # local dev server

import { readFile } from "node:fs/promises";

const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const base = (process.argv[2] || "https://ledgerly.marissebeulah.workers.dev").replace(/\/+$/, "");
const TIMEOUT_MS = 15000;

const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  — ${detail}` : ""}`);
}

async function request(path, init = {}) {
  const response = await fetch(`${base}${path}`, {
    ...init,
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  return { status: response.status, body: await response.text() };
}

async function expect(name, path, init, check) {
  try {
    const response = await request(path, init);
    if (response.status >= 500) {
      record(name, false, `HTTP ${response.status} (server error)`);
      return null;
    }
    const detail = check(response);
    record(name, detail === true, typeof detail === "string" ? detail : `HTTP ${response.status}`);
    return response;
  } catch (error) {
    record(name, false, error?.name === "TimeoutError" ? "timed out" : String(error?.message || error));
    return null;
  }
}

console.log(`Smoke test against ${base} (app ${pkg.version})\n`);

const home = await expect("home page serves", "/", {}, response =>
  response.status === 200 && /<title>[^<]*Ledgerly/i.test(response.body) ? true : `HTTP ${response.status}, no Ledgerly <title>`
);

await expect("bundle version matches package.json", "/app.js", {}, response => {
  const match = response.body.match(/APP_VERSION\s*=\s*"([^"]+)"/);
  if (response.status !== 200) return `HTTP ${response.status}`;
  if (!match) return "APP_VERSION not found in bundle";
  return match[1] === pkg.version ? true : `serving ${match[1]}, expected ${pkg.version}`;
});

await expect("manifest is valid JSON", "/manifest.webmanifest", {}, response => {
  try {
    const manifest = JSON.parse(response.body);
    return manifest.name ? true : "manifest has no name";
  } catch {
    return "manifest is not valid JSON";
  }
});

await expect("service worker serves", "/service-worker.js", {}, response =>
  response.status === 200 && /addEventListener\(\s*["']fetch["']/.test(response.body) ? true : "no fetch handler"
);

await expect("security strip is present in bundle", "/app.js", {}, response =>
  response.body.includes("securityStripText") ? true : "strip markup missing"
);

await expect("anonymous /api/me is rejected", "/api/me", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous recovery-code count is rejected", "/api/me/recovery-codes", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous dashboard is rejected", "/api/dashboard", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

for (const [name, path] of [
  ["bad password is rejected", "/api/auth/login"],
  ["bad recovery code is rejected", "/api/auth/login/recovery"]
]) {
  await expect(name, path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "smoke-test@example.com", password: "definitely-wrong", code: "WRONGCODE1" })
  }, response =>
    response.status === 401 || response.status === 400 ? true : `expected 400/401, got ${response.status}`
  );
}

const failures = results.filter(result => !result.ok);
console.log(`\n${results.length - failures.length}/${results.length} checks passed`);
if (failures.length) {
  console.log(`Failed: ${failures.map(failure => failure.name).join(", ")}`);
  process.exit(1);
}
if (home) console.log("Deployment looks healthy.");
