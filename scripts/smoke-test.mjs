#!/usr/bin/env node
// Read-only post-deploy check: confirms the deployed build serves the app and
// that every authenticated endpoint still rejects anonymous callers. It never
// writes data, so it is safe to run against production after any deploy.
//
//   npm run smoke -- https://<your-app-address>   # the hosted server
//   npm run smoke                                # local dev server (npm run dev)
// LEDGERLY_URL can name the address instead of the argument.

import { readFile } from "node:fs/promises";

// A UTF-8 BOM, if an editor adds one to package.json, would break JSON.parse.
const pkg = JSON.parse((await readFile(new URL("../package.json", import.meta.url), "utf8")).replace(/^\uFEFF/, ""));
const base = (process.argv[2] || process.env.LEDGERLY_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");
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
  return { status: response.status, headers: response.headers, body: await response.text() };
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

// Pages, static files and the API all go through src/app.js, which adds the
// security headers: each must send the same ones.
const SECURITY_HEADERS = [
  "content-security-policy",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
  "cross-origin-opener-policy",
  // HSTS is sent over https only, so a local http server leaves it out.
  ...(base.startsWith("https:") ? ["strict-transport-security"] : [])
];
const workerHeaders = (await expect("API sends security headers", "/api/me", {}, response => {
  const missing = SECURITY_HEADERS.filter(name => !response.headers.get(name));
  return missing.length ? `missing ${missing.join(", ")}` : true;
}))?.headers;
for (const path of ["/", "/app.js", "/vendor/tesseract/tesseract.min.js"]) {
  await expect(`${path} sends the API's security headers`, path, {}, response => {
    if (response.status !== 200) return `HTTP ${response.status}`;
    if (!workerHeaders) return "no API headers to compare";
    const differs = SECURITY_HEADERS.filter(name => response.headers.get(name) !== workerHeaders.get(name));
    return differs.length ? `differs from the API: ${differs.join(", ")} (see the headers middleware in src/app.js)` : true;
  });
}

await expect("iPhone and in-app browser install guide is in the bundle", "/app.js", {}, response =>
  response.body.includes("openInstallGuide") && response.body.includes("Open as Web App") && response.body.includes("installCardSlot")
    ? true
    : "install guide is missing"
);

await expect("wallet fee is in the bundle", "/app.js", {}, response =>
  response.body.includes("reviewWalletFeeInput") && response.body.includes("walletFee: values.walletFee")
    ? true
    : "wallet fee field is missing"
);

await expect("Load screen is in the bundle", "/app.js", {}, response =>
  response.body.includes("function loadView") && response.body.includes("reviewProductInput") &&
  response.body.includes('id="loadReceiptInput"')
    ? true
    : "Load screen is missing"
);

await expect("Load tab is in the app shell", "/", {}, response =>
  response.body.includes('data-view="load"') ? true : "Load tab is missing"
);

for (const [name, path, title] of [
  ["Terms of Service page serves", "/terms", "Terms of Service"],
  ["Privacy Policy page serves", "/privacy", "Privacy Policy"]
]) {
  await expect(name, path, {}, response => {
    if (response.status >= 300 && response.status < 400) return `redirects to ${response.headers.get("location")}`;
    return response.status === 200 && response.body.includes(title) ? true : `HTTP ${response.status}, no "${title}"`;
  });
}

await expect("public plan prices serve", "/api/public/plans", {}, response => {
  try {
    const data = JSON.parse(response.body);
    return Array.isArray(data.plans) && data.plans.length && data.trialDays > 0 ? true : "plans missing";
  } catch {
    return "not JSON";
  }
});

await expect("plan, forgot-password and admin screens are in the bundle", "/app.js", {}, response =>
  ["function openPlans", "function showForgotPassword", "function openAdmin", "paintSubscriptionBanner"].every(part => response.body.includes(part))
    ? true
    : "a 2.16 screen is missing"
);

await expect("service worker serves", "/service-worker.js", {}, response =>
  response.status === 200 && /addEventListener\(\s*["']fetch["']/.test(response.body) ? true : "no fetch handler"
);

await expect("security strip is present in bundle", "/app.js", {}, response =>
  response.body.includes("securityStripText") ? true : "strip markup missing"
);

await expect("GCash wallet flow is present without bank/top-up UI", "/app.js", {}, response =>
  response.status === 200 &&
  response.body.includes("walletQrInput") &&
  response.body.includes("openGcashCashIn") &&
  response.body.includes("reviewCashInButton") &&
  response.body.includes("reviewCashOutButton") &&
  !response.body.includes("/api/bank-accounts") &&
  !response.body.includes("/api/topup")
    ? true
    : "GCash wallet flow is incomplete or a retired API is still referenced"
);

await expect("receipt capture and QR scan controls are present", "/app.js", {}, response =>
  response.status === 200 &&
  response.body.includes('id="scanWalletQr"') &&
  response.body.includes('id="cashInReceiptInput"') &&
  response.body.includes('id="cashOutReceiptInput"') &&
  response.body.includes("parseReceiptText") &&
  response.body.includes("extractGcashMobile")
    ? true
    : "receipt capture or wallet QR scanning is missing"
);

await expect("receipt parser serves and reads a GCash receipt", "/receipt-parse.js", {}, response => {
  if (response.status !== 200) return `HTTP ${response.status}`;
  if (!/LedgerlyReceipt|parseReceiptText/.test(response.body)) return "parser API missing";
  try {
    const parser = new Function(`${response.body}; return globalThis.LedgerlyReceipt;`)();
    const parsed = parser.parseReceiptText("GCash\nYou sent PHP 1,000.00\nto Juan Dela Cruz\n0917 123 4567\nReference No. 1234567890123\nService Fee PHP 10.00");
    return parsed.amount === 1000 && parsed.fee === 10 && parsed.mobile === "09171234567"
      ? true
      : `unexpected parse: ${JSON.stringify(parsed)}`;
  } catch (error) {
    return `parser failed: ${error.message}`;
  }
});

await expect("fee tier editor is present", "/app.js", {}, response =>
  response.status === 200 &&
  response.body.includes('id="editFeesButton"') &&
  response.body.includes("data-open-fees") &&
  response.body.includes("/api/fees")
    ? true
    : "fee editor markup is missing"
);

await expect("fee rules charge range tiers", "/fee-rules.js", {}, response => {
  if (response.status !== 200) return `HTTP ${response.status}`;
  if (!/LedgerlyFees|computeFee/.test(response.body)) return "fee rules API missing";
  try {
    const fees = new Function(`${response.body}; return globalThis.LedgerlyFees;`)();
    const rules = fees.normalizeRules({
      tiers: [
        { upTo: 500, mode: "fixed", value: 5 },
        { upTo: 1000, mode: "fixed", value: 8 },
        { upTo: null, mode: "percent", value: 2 }
      ]
    }).rules;
    const cheap = fees.computeFee(rules, 300);
    const percent = fees.computeFee(rules, 1500);
    return cheap === 5 && percent === 30
      ? true
      : `unexpected fees: ₱${cheap} on ₱300, ₱${percent} on ₱1,500`;
  } catch (error) {
    return `fee rules failed: ${error.message}`;
  }
});

await expect("anonymous fee save is rejected", "/api/fees", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ tiers: [{ upTo: null, mode: "fixed", value: 5 }] })
}, response => response.status === 401 ? true : `expected 401, got ${response.status}`);

await expect("anonymous /api/me is rejected", "/api/me", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous recovery-code count is rejected", "/api/me/recovery-codes", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("cash-in calculator, offline queue, shifts and team are in the bundle", "/app.js", {}, response =>
  response.status === 200 &&
  response.body.includes("computeCashInPlan") &&
  response.body.includes("syncQueue") &&
  response.body.includes("/api/shifts/close") &&
  response.body.includes("/api/team/invites") &&
  response.body.includes("/void")
    ? true
    : "a 2.12 feature is missing from the bundle"
);

await expect("GCash, Maya, GoTyme and MariBank wallets are in the bundle", "/app.js", {}, response =>
  response.status === 200 &&
  ["gcash", "maya", "gotyme", "maribank"].every(id => response.body.includes(`id: "${id}"`)) &&
  response.body.includes("openWalletManager") &&
  response.body.includes("/api/wallet/enabled")
    ? true
    : "a wallet or the wallet manager is missing from the bundle"
);

await expect("every wallet opens its app through its own deep link", "/app.js", {}, response =>
  response.status === 200 &&
  ["com.mynt.gcash/app", "paymaya", "walletdashboard", "gotyme.onelink.me/YCuh", "seabankph", "app/main"].every(part => response.body.includes(part)) &&
  !response.body.includes("intent://open#Intent")
    ? true
    : "a wallet app link is missing from the bundle"
);

await expect("service worker marks offline API answers", "/service-worker.js", {}, response =>
  response.body.includes("X-Ledgerly-Offline") ? true : "offline header missing"
);

for (const [name, path, method] of [
  ["anonymous shift read is rejected", "/api/shifts/current", "GET"],
  ["anonymous shift open is rejected", "/api/shifts/open", "POST"],
  ["anonymous team read is rejected", "/api/team", "GET"],
  ["anonymous invite is rejected", "/api/team/invites", "POST"],
  ["anonymous void is rejected", "/api/transactions/INP-00000000-000000000/void", "POST"],
  ["anonymous ledger read is rejected", "/api/transactions?from=2026-01-01&to=2026-01-01", "GET"],
  ["anonymous wallet list is rejected", "/api/wallets", "GET"],
  ["anonymous wallet on/off is rejected", "/api/wallet/enabled", "POST"],
  ["anonymous plan read is rejected", "/api/subscription", "GET"],
  ["anonymous admin store list is rejected", "/api/admin/stores", "GET"],
  ["anonymous admin payment is rejected", "/api/admin/stores/1/payments", "POST"],
  ["anonymous admin restore is rejected", "/api/admin/stores/1/restore", "POST"],
  ["anonymous admin delete is rejected", "/api/admin/stores/1/delete", "POST"]
]) {
  await expect(name, path, method === "POST"
    ? { method, headers: { "content-type": "application/json" }, body: "{}" }
    : {}, response => response.status === 401 ? true : `expected 401, got ${response.status}`);
}

await expect("anonymous authenticator confirm is rejected", "/api/me/two-factor/confirm", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code: "000000" })
}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous dashboard is rejected", "/api/dashboard", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous wallet read is rejected", "/api/wallet", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous QR read is rejected", "/api/wallet/qr", {}, response =>
  response.status === 401 ? true : `expected 401, got ${response.status}`
);

await expect("anonymous balance sync is rejected", "/api/wallet/balance", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ balance: 100 })
}, response => response.status === 401 ? true : `expected 401, got ${response.status}`);

await expect("bank account API is removed", "/api/bank-accounts", {}, response =>
  response.status === 404 ? true : `expected 404, got ${response.status}`
);

await expect("top-up API is removed", "/api/topup", {}, response =>
  response.status === 404 ? true : `expected 404, got ${response.status}`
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
