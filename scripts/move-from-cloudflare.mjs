#!/usr/bin/env node
// One-time move of Ledgerly's data from Cloudflare D1 to Turso.
//
//   npm run move:from-cloudflare -- --env turso
//
// 1. Downloads both D1 databases in full (schema and rows) with wrangler,
//    which must be logged in to the Cloudflare account (npx wrangler login),
//    into .d1-export/ (ignored by git; it holds password hashes).
// 2. Replays them into the Turso databases in .env.turso (LEDGERLY_DB_*,
//    BACKUP_DB_*), which must be new and empty: it refuses otherwise.
// 3. Applies any migration D1 did not have yet.
//
// Anything recorded on the old site after step 1 is not moved, so stop using
// the old site (and the old APK) before running this. Add --skip-download to
// replay files downloaded earlier.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadSettings, open, runSqlFile, userTables } from "./lib/db.mjs";

const settingsFile = loadSettings();
const wrangler = join("node_modules", "wrangler", "bin", "wrangler.js");
const SOURCES = [
  { d1: "ledgerly", which: "main", file: ".d1-export/d1-ledgerly.sql" },
  { d1: "ledgerly-backups", which: "backup", file: ".d1-export/d1-ledgerly-backups.sql" }
];

for (const source of SOURCES) {
  const { url } = open(source.which);
  if (url.startsWith("file:") && !process.argv.includes("--to-local")) {
    throw new Error(`${source.which === "main" ? "LEDGERLY_DB_URL" : "BACKUP_DB_URL"} is not set in ${settingsFile}: it should be the Turso database (libsql://…). Add --to-local to move into the local files instead.`);
  }
}

if (!process.argv.includes("--skip-download")) {
  if (!existsSync(wrangler)) throw new Error("wrangler is not installed: run npm install first.");
  mkdirSync(".d1-export", { recursive: true });
  for (const source of SOURCES) {
    console.log(`Downloading D1 ${source.d1} ...`);
    execFileSync(process.execPath, [wrangler, "d1", "export", source.d1, "--remote", "--output", source.file], { stdio: "inherit" });
  }
}

for (const source of SOURCES) {
  const { url, db } = open(source.which);
  const existing = await userTables(db);
  if (existing.length) {
    throw new Error(`${url} already has tables (${existing.join(", ")}). Use a new, empty Turso database.`);
  }
  console.log(`Replaying ${source.file} into ${url} ...`);
  const text = readFileSync(source.file, "utf8");
  // Cloudflare's own tables (_cf_…) stay behind.
  const { statements } = await runSqlFile(db, text, { skip: statement => /^\s*(CREATE TABLE|INSERT INTO)\s+"?_cf_/i.test(statement) });
  const tables = await userTables(db);
  console.log(`  ${statements} statement(s); tables: ${tables.join(", ")}`);
  for (const table of tables) {
    const { count } = await db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).first();
    console.log(`    ${table}: ${count} row(s)`);
  }
}

console.log("\nApplying any newer migrations ...");
execFileSync(process.execPath, ["scripts/db-migrate.mjs", ...process.argv.slice(2).filter(value => value !== "--skip-download" && value !== "--to-local")], { stdio: "inherit" });
console.log("\nData moved. Compare the row counts above with the old site before switching over.");
