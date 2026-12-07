#!/usr/bin/env node
// Applies migrations/*.sql that the database has not had yet, in order, each
// in its own transaction. Applied ones are listed in the d1_migrations table
// (the name Cloudflare D1 used, so a database moved from D1 keeps its list).
//
//   npm run db:migrate                     the local development database
//   npm run db:migrate -- --env turso      the database in .env.turso
import { readdirSync, readFileSync } from "node:fs";
import { loadSettings, open } from "./lib/db.mjs";

loadSettings();
const { url, db } = open("main");
console.log(`Migrating ${url.replace(/\?.*$/, "")}`);

await db.prepare(`
  CREATE TABLE IF NOT EXISTS d1_migrations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE,
    applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
  )
`).run();
const { results } = await db.prepare("SELECT name FROM d1_migrations").all();
const applied = new Set(results.map(row => row.name));

const files = readdirSync("migrations").filter(name => /^\d+_.*\.sql$/.test(name)).sort();
let count = 0;
for (const name of files) {
  if (applied.has(name)) continue;
  const sql = readFileSync(`migrations/${name}`, "utf8").replace(/^﻿/, "");
  // Foreign keys stay off while a migration rebuilds tables (SQLite's advice):
  // with them on, DROP TABLE would cascade-delete the rows being kept.
  await db.script(`BEGIN;\n${sql}\n;\nINSERT INTO d1_migrations (name) VALUES ('${name.replace(/'/g, "''")}');\nCOMMIT;`);
  console.log(`applied ${name}`);
  count++;
}
console.log(count ? `${count} migration(s) applied.` : "Already up to date.");
