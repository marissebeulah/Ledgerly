#!/usr/bin/env node
// Exports the Ledgerly tables from a remote D1 database into a SQL file that
// can be replayed into a different Cloudflare account's database.
//
//   node scripts/export-d1.mjs [--database ledgerly] [--out .d1-export/ledgerly-data.sql]
//
// Then, once the target database exists and its migrations are applied:
//   npx wrangler d1 execute <target-db> --remote --file=.d1-export/ledgerly-data.sql

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Calling the local wrangler entry point avoids shell quoting problems on
// Windows, where npx would split the SQL string into separate arguments.
const wranglerEntry = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "wrangler", "bin", "wrangler.js");

// Order matters: parents before children. Tables that do not exist yet (an
// older schema, before a migration) are skipped.
const TABLES = [
  "stores",
  "users",
  "gcash_wallets",
  "wallets",
  "recovery_codes",
  "sessions",
  "shifts",
  "store_invites",
  "transactions"
];

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const database = arg("database", "ledgerly");
const outFile = arg("out", ".d1-export/ledgerly-data.sql");

function query(sql) {
  const stdout = execFileSync(
    process.execPath,
    [wranglerEntry, "d1", "execute", database, "--remote", "--json", "--command", sql],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
  const start = stdout.indexOf("[");
  if (start === -1) throw new Error(`Unexpected wrangler output for: ${sql}\n${stdout}`);
  const parsed = JSON.parse(stdout.slice(start));
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || first.success === false) {
    throw new Error(`Query failed: ${sql}\n${JSON.stringify(first, null, 2)}`);
  }
  return first.results || [];
}

function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

const statements = [
  "-- Ledgerly data export. Replay into a database that already has the migrations applied.",
  "PRAGMA foreign_keys = OFF;",
  "BEGIN TRANSACTION;"
];
let totalRows = 0;

const existingTables = new Set(
  query("SELECT name FROM sqlite_master WHERE type = 'table'").map(row => row.name)
);

for (const table of TABLES) {
  if (!existingTables.has(table)) {
    console.log(`${table}: not in this database, skipped`);
    continue;
  }
  const rows = query(`SELECT * FROM ${table}`);
  statements.push(`DELETE FROM ${table};`);
  for (const row of rows) {
    const columns = Object.keys(row);
    statements.push(
      `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(column => literal(row[column])).join(", ")});`
    );
  }
  totalRows += rows.length;
  console.log(`${table}: ${rows.length} row(s)`);
}

statements.push("COMMIT;", "");

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, statements.join("\n"), "utf8");
console.log(`\nWrote ${totalRows} row(s) to ${outFile}`);
console.log("Import with:");
console.log(`  npx wrangler d1 execute <target-database> --remote --file=${outFile}`);
