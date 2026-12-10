#!/usr/bin/env node
// Deploys Ledgerly to Netlify from this computer.
//
//   node scripts/deploy-netlify.mjs
//
// 1. Finds the site (NETLIFY_SITE_ID in .env.deploy), or creates one on first
//    use with a free name (ledgerly, ledgerly-app, ...) and saves its id there.
// 2. Sets the site's environment variables: the databases from .env.turso,
//    PRODUCTION=1, and ADMIN_EMAILS / SMTP_USER / SMTP_PASS / SMTP_HOST /
//    SMTP_PORT / EMAIL_FROM / UTC_OFFSET_MINUTES from .env.production if that
//    file exists, else .env. Without SMTP_USER and SMTP_PASS nobody could get
//    a sign-in code, so it stops. It also stops if the Turso database is
//    missing a migration (npm run db:migrate -- --env turso).
// 3. Deploys public/ and netlify/functions to production with the Netlify
//    CLI (kept outside the project in .tools/netlify; installed on first use)
//    and prints the address.
//
// Needs NETLIFY_AUTH_TOKEN in .env.deploy (Netlify: User settings >
// Applications > Personal access tokens). .env.* files are ignored by git.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { D1Database } from "../src/platform/d1.js";
import { openDatabase } from "../src/platform/open-node.js";

const CLI_VERSION = "27.23.0";
const CLI = ".tools/netlify/node_modules/netlify-cli/bin/run.js";

function readEnvFile(file) {
  return existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
}

const deploySettings = readEnvFile(".env.deploy");
const token = deploySettings.NETLIFY_AUTH_TOKEN || process.env.NETLIFY_AUTH_TOKEN;
if (!token) throw new Error("Put NETLIFY_AUTH_TOKEN in .env.deploy first.");

async function api(method, path, body) {
  const response = await fetch(`https://api.netlify.com/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "User-Agent": "ledgerly-deploy" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!response.ok) {
    const error = new Error(`Netlify API ${method} ${path}: HTTP ${response.status} ${text.slice(0, 300)}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

// The production settings.
const turso = readEnvFile(".env.turso");
for (const key of ["LEDGERLY_DB_URL", "LEDGERLY_DB_TOKEN", "BACKUP_DB_URL", "BACKUP_DB_TOKEN"]) {
  if (!turso[key] || turso[key].startsWith("file:")) throw new Error(`${key} is missing from .env.turso (run node scripts/setup-turso.mjs).`);
}
const local = readEnvFile(existsSync(".env.production") ? ".env.production" : ".env");
const vars = { ...turso, PRODUCTION: "1", AWS_LAMBDA_JS_RUNTIME: "nodejs24.x" };
for (const key of ["ADMIN_EMAILS", "SMTP_USER", "SMTP_PASS", "SMTP_HOST", "SMTP_PORT", "EMAIL_FROM", "UTC_OFFSET_MINUTES"]) {
  if (local[key]) vars[key] = local[key];
}
if (!vars.SMTP_USER || !vars.SMTP_PASS) {
  throw new Error(`Put SMTP_USER (the Gmail address) and SMTP_PASS (its app password) in ${existsSync(".env.production") ? ".env.production" : ".env"} first: every sign-in needs an emailed code. See "Email" in the README.`);
}

// The live database must have every migration before the new server runs.
{
  const database = new D1Database(openDatabase(turso.LEDGERLY_DB_URL, turso.LEDGERLY_DB_TOKEN));
  const { results } = await database.prepare("SELECT name FROM d1_migrations").all();
  const applied = new Set(results.map(row => row.name));
  const missing = readdirSync("migrations").filter(name => /^\d+_.*\.sql$/.test(name) && !applied.has(name));
  if (missing.length) {
    throw new Error(`The Turso database is missing ${missing.join(", ")}. Run npm run db:migrate -- --env turso first.`);
  }
}

// 1. The site.
let site;
if (deploySettings.NETLIFY_SITE_ID) {
  site = await api("GET", `/sites/${deploySettings.NETLIFY_SITE_ID}`);
} else {
  const random = Math.random().toString(36).slice(2, 7);
  for (const name of ["ledgerly", "ledgerly-app", "ledgerly-pos", "ledgerly-ph", `ledgerly-${random}`]) {
    try {
      site = await api("POST", "/sites", { name });
      break;
    } catch (error) {
      if (error.status !== 422 && error.status !== 400) throw error;
      console.log(`  ${name}.netlify.app is taken`);
    }
  }
  if (!site) throw new Error("No free site name; set NETLIFY_SITE_ID in .env.deploy to an existing site.");
  appendFileSync(".env.deploy", `${readFileSync(".env.deploy", "utf8").endsWith("\n") ? "" : "\n"}NETLIFY_SITE_ID=${site.id}\n`);
  console.log(`Created site ${site.name} (id saved in .env.deploy)`);
}
console.log(`Netlify site: ${site.name}`);
// New sites can start behind Netlify's team login ("visitor access"), which
// answers every visitor, the API and the Android app included, with a 401.
if (site.sso_login) {
  site = await api("PATCH", `/sites/${site.id}`, { sso_login: false });
  console.log("Turned off Netlify team-login protection, so the public can open the site");
}

// 2. Settings: each one replaced, so a changed value always takes effect.
const account = site.account_id || site.account_slug;
const existing = await api("GET", `/accounts/${account}/env?site_id=${site.id}`);
for (const key of Object.keys(vars)) {
  if (existing.some(item => item.key === key)) await api("DELETE", `/accounts/${account}/env/${key}?site_id=${site.id}`);
}
await api("POST", `/accounts/${account}/env?site_id=${site.id}`,
  Object.entries(vars).map(([key, value]) => ({ key, values: [{ value, context: "all" }] })));
console.log(`Settings: ${Object.keys(vars).join(", ")}`);

// 3. Deploy.
if (!existsSync(CLI)) {
  console.log(`Installing the Netlify CLI ${CLI_VERSION} into .tools/netlify ...`);
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const install = spawnSync(npm, ["install", "--prefix", ".tools/netlify", "--no-audit", "--no-fund", `netlify-cli@${CLI_VERSION}`], { stdio: "inherit", shell: process.platform === "win32" });
  if (install.status !== 0) throw new Error("Could not install the Netlify CLI.");
}
console.log("Deploying ...");
const result = spawnSync(process.execPath, [CLI, "deploy", "--prod", "--no-build", "--dir", "public", "--functions", "netlify/functions", "--site", site.id, "--json"], {
  encoding: "utf8",
  env: { ...process.env, NETLIFY_AUTH_TOKEN: token, NETLIFY_SITE_ID: site.id },
  maxBuffer: 64 * 1024 * 1024
});
const stdout = (result.stdout || "").trim();
if (result.status !== 0) throw new Error(`netlify deploy failed (exit ${result.status}):\n${result.stderr}\n${stdout}`);
let deployed = null;
try { deployed = JSON.parse(stdout.slice(stdout.indexOf("{"))); } catch { /* not JSON */ }
console.log(`\nDeployed: ${site.ssl_url || deployed?.url || `https://${site.name}.netlify.app`}`);
if (deployed?.logs) console.log(`Deploy log: ${deployed.logs}`);
