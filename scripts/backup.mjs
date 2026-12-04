#!/usr/bin/env node
// Lists the nightly backups in the ledgerly-backups database (written by
// runNightly in src/worker.js), or downloads one as a .sql file.
//
//   npm run db:backups                          list the backups
//   npm run db:backups -- --day 2026-12-04      download that day's backup
//        [--out .d1-export/backup-2026-12-04.sql]
//
// Add --local (and --persist-to <dir>) to read a local wrangler dev database.
//
// To restore, replay the file into a database whose migrations are applied.
// It replaces every table it holds (sign-in sessions are not in it, so
// everyone signs in again):
//   npx wrangler d1 execute ledgerly --remote --file=.d1-export/backup-2026-12-04.sql
// Before restoring over the live database, take a copy of it first
// (npm run db:export) or note a Time Travel bookmark
// (npx wrangler d1 time-travel info ledgerly).

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const wranglerEntry = join(dirname(fileURLToPath(import.meta.url)), "..", "node_modules", "wrangler", "bin", "wrangler.js");

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const database = arg("database", "ledgerly-backups");
const day = arg("day", "");
const local = process.argv.includes("--local");
const persistTo = arg("persist-to", "");

function query(sql) {
  const args = [wranglerEntry, "d1", "execute", database, local ? "--local" : "--remote", "--json", "--command", sql];
  if (persistTo) args.push("--persist-to", persistTo);
  const stdout = execFileSync(process.execPath, args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const start = stdout.indexOf("[");
  if (start === -1) throw new Error(`Unexpected wrangler output for: ${sql}\n${stdout}`);
  const parsed = JSON.parse(stdout.slice(start));
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || first.success === false) throw new Error(`Query failed: ${sql}\n${JSON.stringify(first, null, 2)}`);
  return first.results || [];
}

if (!day) {
  const rows = query(`
    SELECT day, COUNT(*) AS parts, SUM(rows) AS rows, SUM(LENGTH(sql)) AS chars, MIN(created_at) AS created_at
    FROM backup_parts GROUP BY day ORDER BY day DESC
  `);
  if (!rows.length) {
    console.log("No backups yet. The first one is written at 02:00 Manila time.");
  } else {
    console.log("Day         Rows     Size     Written (UTC)");
    for (const row of rows) {
      console.log(`${row.day}  ${String(row.rows).padEnd(7)}  ${(row.chars / 1024).toFixed(0).padStart(5)} KB  ${row.created_at}`);
    }
    console.log(`\nDownload one with: npm run db:backups -- --day ${rows[0].day}`);
  }
} else {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Give --day as YYYY-MM-DD.");
  const { parts } = query(`SELECT COUNT(*) AS parts FROM backup_parts WHERE day = '${day}'`)[0];
  if (!parts) throw new Error(`There is no backup for ${day}. Run npm run db:backups to list them.`);
  const chunks = [];
  for (let part = 0; part < parts; part++) {
    chunks.push(query(`SELECT sql FROM backup_parts WHERE day = '${day}' AND part = ${part}`)[0].sql);
  }
  const outFile = arg("out", `.d1-export/backup-${day}.sql`);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, chunks.join("\n") + "\n");
  console.log(`Wrote ${outFile} (${parts} part${parts === 1 ? "" : "s"}). It holds password hashes: keep it private.`);
}
