#!/usr/bin/env node
// Lists the nightly backups in the backup database (written by runNightly in
// src/app.js), or downloads one as a .sql file.
//
//   npm run db:backups -- --env turso                      list the backups
//   npm run db:backups -- --env turso --day 2026-12-04     download that day's
//        [--out .d1-export/backup-2026-12-04.sql]
//
// Without --env it reads the local development backup database.
//
// To restore, replay the file into the main database. It replaces every table
// it holds (sign-in sessions are not in it, so everyone signs in again):
//   npm run db:sql -- .d1-export/backup-2026-12-04.sql --env turso
// Before restoring over the live database, take a copy of it first:
//   npm run db:export -- --env turso
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { arg, loadSettings, open } from "./lib/db.mjs";

loadSettings();
const { db } = open("backup");
const day = arg("day", "");

if (!day) {
  const tables = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'backup_parts'").all();
  const { results: rows } = tables.results.length ? await db.prepare(`
    SELECT day, COUNT(*) AS parts, SUM(rows) AS rows, SUM(LENGTH(sql)) AS chars, MIN(created_at) AS created_at
    FROM backup_parts GROUP BY day ORDER BY day DESC
  `).all() : { results: [] };
  if (!rows.length) {
    console.log("No backups yet. The first one is written at 02:00 Manila time.");
  } else {
    console.log("Day         Rows     Size     Written (UTC)");
    for (const row of rows) {
      console.log(`${row.day}  ${String(row.rows).padEnd(7)}  ${(row.chars / 1024).toFixed(0).padStart(5)} KB  ${row.created_at}`);
    }
    console.log(`\nDownload one with: npm run db:backups -- --day ${rows[0].day}${arg("env", "") ? ` --env ${arg("env")}` : ""}`);
  }
} else {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Give --day as YYYY-MM-DD.");
  const { results: parts } = await db.prepare("SELECT sql FROM backup_parts WHERE day = ? ORDER BY part").bind(day).all();
  if (!parts.length) throw new Error(`There is no backup for ${day}. Run npm run db:backups to list them.`);
  const outFile = arg("out", `.d1-export/backup-${day}.sql`);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, parts.map(part => part.sql).join("\n") + "\n");
  console.log(`Wrote ${outFile} (${parts.length} part${parts.length === 1 ? "" : "s"}). It holds password hashes: keep it private.`);
}
