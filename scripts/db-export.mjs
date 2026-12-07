#!/usr/bin/env node
// Downloads every table's rows (not sign-in sessions) as a SQL file that
// replays into a database with the same migrations: a copy to keep before
// restoring a backup or changing the database by hand.
//
//   npm run db:export -- --env turso [--out .d1-export/ledgerly-data.sql]
//   npm run db:export                 (the local development database)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { arg, loadSettings, open, userTables } from "./lib/db.mjs";

loadSettings();
const { url, db } = open("main");
const outFile = arg("out", ".d1-export/ledgerly-data.sql");
const SKIP = new Set(["sessions", "d1_migrations"]);

function literal(value) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (value instanceof ArrayBuffer) {
    return `X'${Array.from(new Uint8Array(value), byte => byte.toString(16).padStart(2, "0")).join("")}'`;
  }
  return `'${String(value).replace(/'/g, "''")}'`;
}

const tables = (await userTables(db)).filter(name => !SKIP.has(name));
const lines = [`-- Ledgerly data export of ${url} at ${new Date().toISOString()}.`, "-- Replay with npm run db:sql into a database that has the migrations applied."];
for (const table of tables) lines.push(`DELETE FROM "${table}";`);
let total = 0;
for (const table of tables) {
  let lastRowid = 0;
  let count = 0;
  for (;;) {
    const { results } = await db.prepare(`SELECT rowid AS export_rowid, * FROM "${table}" WHERE rowid > ? ORDER BY rowid LIMIT 500`).bind(lastRowid).all();
    for (const row of results) {
      lastRowid = row.export_rowid;
      const columns = Object.keys(row).filter(column => column !== "export_rowid");
      lines.push(`INSERT INTO "${table}" (${columns.map(column => `"${column}"`).join(", ")}) VALUES (${columns.map(column => literal(row[column])).join(", ")});`);
      count++;
    }
    if (results.length < 500) break;
  }
  total += count;
  console.log(`${table}: ${count} row(s)`);
}
mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, lines.join("\n") + "\n", "utf8");
console.log(`\nWrote ${total} row(s) to ${outFile}. It holds password hashes: keep it private.`);
