#!/usr/bin/env node
// Creates Ledgerly's two Turso databases (ledgerly, ledgerly-backups) through
// Turso's Platform API, makes a token for each, and writes .env.turso.
//
//   node scripts/setup-turso.mjs
//
// Needs TURSO_API_TOKEN in .env.deploy (Turso dashboard: Settings > API
// Tokens). Both files are ignored by git. It refuses to touch databases that
// already exist, so it never overwrites data.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

if (existsSync(".env.deploy")) process.loadEnvFile(".env.deploy");
const apiToken = process.env.TURSO_API_TOKEN;
if (!apiToken) throw new Error("Put TURSO_API_TOKEN in .env.deploy first.");
const NAMES = { main: "ledgerly", backup: "ledgerly-backups" };

async function api(method, path, body) {
  const response = await fetch(`https://api.turso.tech${path}`, {
    method,
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let data = null;
  try { data = JSON.parse(text); } catch { /* not JSON */ }
  if (!response.ok) throw new Error(`Turso API ${method} ${path}: HTTP ${response.status} ${text.slice(0, 300)}`);
  return data;
}

// The organization: the only one, or the personal one.
const orgs = await api("GET", "/v1/organizations");
const org = orgs.length === 1 ? orgs[0] : orgs.find(item => item.type === "personal") || orgs[0];
if (!org) throw new Error("This Turso token sees no organization.");
console.log(`Turso organization: ${org.slug}`);

// Ohio first: Netlify's free plan runs the functions in us-east-2 (Ohio), and
// each request makes several database queries, so the database belongs next to
// the functions, not next to the stores. Then every other location Turso
// lists: a plan may refuse a region, so each is tried until one is accepted.
const { locations } = await api("GET", "/v1/locations");
const codes = Object.keys(locations);
const preference = [/us-east-2/i, /us-east-1|^iad$/i, /us-/i];
const ordered = [...new Set([...preference.flatMap(pattern => codes.filter(code => pattern.test(code))), ...codes])];

const { groups = [] } = await api("GET", `/v1/organizations/${org.slug}/groups`);
let group = groups[0];
if (!group) {
  for (const location of ordered) {
    try {
      group = (await api("POST", `/v1/organizations/${org.slug}/groups`, { name: "default", location })).group;
      console.log(`Created group ${group.name} in ${locations[location] || location}`);
      break;
    } catch (error) {
      if (!/HTTP 4\d\d/.test(error.message)) throw error;
      console.log(`  ${locations[location] || location}: not accepted (${error.message.replace(/^.*HTTP /, "HTTP ").slice(0, 120)})`);
    }
  }
  if (!group) throw new Error("Turso accepted none of its locations for a new group; create one database in the dashboard, then run this again.");
} else {
  console.log(`Using group ${group.name} (${(group.locations || [group.primary]).map(code => locations[code] || code).join(", ")})`);
}

const { databases = [] } = await api("GET", `/v1/organizations/${org.slug}/databases`);
const taken = Object.values(NAMES).filter(name => databases.some(db => db.Name === name));
if (taken.length) throw new Error(`Already in Turso: ${taken.join(", ")}. This script only creates new databases; delete them in the dashboard or write .env.turso by hand.`);

const settings = {};
for (const [which, name] of Object.entries(NAMES)) {
  const { database } = await api("POST", `/v1/organizations/${org.slug}/databases`, { name, group: group.name });
  const { jwt } = await api("POST", `/v1/organizations/${org.slug}/databases/${name}/auth/tokens?expiration=never&authorization=full-access`);
  const prefix = which === "main" ? "LEDGERLY_DB" : "BACKUP_DB";
  settings[`${prefix}_URL`] = `libsql://${database.Hostname}`;
  settings[`${prefix}_TOKEN`] = jwt;
  console.log(`Created ${name}: libsql://${database.Hostname}`);
}

const previous = existsSync(".env.turso") ? readFileSync(".env.turso", "utf8") : "";
if (previous.trim()) writeFileSync(`.env.turso.old-${Date.now()}`, previous);
writeFileSync(".env.turso", [
  "# Ledgerly's Turso databases (scripts/setup-turso.mjs). Ignored by git: holds tokens.",
  ...Object.entries(settings).map(([key, value]) => `${key}=${value}`),
  ""
].join("\n"));
console.log("Wrote .env.turso");
