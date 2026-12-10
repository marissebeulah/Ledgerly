#!/usr/bin/env node
// Runs SQL against a database: a file (the demo seed, a backup to restore, an
// export to replay), or one statement given with --command (its rows are
// printed).
//
//   npm run db:sql -- <file.sql>                     local development database
//   npm run db:sql -- <file.sql> --env turso         the database in .env.turso
//   npm run db:sql -- <file.sql> --backup-db         the backup database instead
//   npm run db:sql -- --env turso --command "SELECT id, email FROM users"
//
// A backup replaces every table it holds. Before restoring over the live
// database, download a copy of it first: npm run db:export -- --env turso
import { readFileSync } from "node:fs";
import { arg, loadSettings, open, runSqlFile } from "./lib/db.mjs";

loadSettings();
const { url, db } = open(process.argv.includes("--backup-db") ? "backup" : "main");
const command = arg("command", "");

if (command) {
  const { results, meta } = await db.prepare(command).all();
  if (results.length) console.table(results);
  console.log(`${results.length} row(s), ${meta.changes} change(s).`);
} else {
  const file = process.argv.slice(2).find(value => value.endsWith(".sql"));
  if (!file) throw new Error("Give the .sql file to run, or --command \"SQL\".");
  const text = readFileSync(file, "utf8").replace(/^﻿/, "");
  if (/demo/i.test(file) && !url.startsWith("file:")) {
    throw new Error("The demo seed has a publicly known password: it only goes into a local database.");
  }
  console.log(`Running ${file} on ${url}`);
  const { statements, pieces } = await runSqlFile(db, text);
  console.log(`Done: ${statements} statement(s)${pieces > 1 ? ` in ${pieces} pieces` : ""}.`);
}
