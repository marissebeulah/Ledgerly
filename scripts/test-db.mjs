#!/usr/bin/env node
// Checks the database layer src/app.js runs on (src/platform/d1.js) with both
// engines: the local SQLite file, and Turso's HTTP protocol (hrana.js) against
// a stand-in server built from Turso's published spec. Like Turso, the stand-in
// opens a new connection with foreign keys off for every HTTP request, so the
// test catches a PRAGMA foreign_keys that does not reach the statements.
//
//   npm run test:db
//   npm run test:db -- --env turso    also against the real Turso database in
//                                     .env.turso (uses and drops test tables)
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { D1Database } from "../src/platform/d1.js";
import { HranaEngine } from "../src/platform/hrana.js";
import { LocalSqliteEngine } from "../src/platform/sqlite-local.js";
import { arg, loadSettings } from "./lib/db.mjs";
import { startStandIn } from "./lib/turso-stand-in.mjs";

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail ? `  — ${detail}` : ""}`);
}
async function rejects(promise, pattern) {
  try {
    await promise;
    return "did not fail";
  } catch (error) {
    return pattern.test(error.message) ? true : error.message;
  }
}

/* ---------- the checks, the same for every engine ---------- */

async function suite(label, db) {
  console.log(`\n${label}`);
  await db.script(`
    DROP TABLE IF EXISTS test_child; DROP TABLE IF EXISTS test_parent;
    CREATE TABLE test_parent (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, score REAL, data BLOB, flag INTEGER, big INTEGER);
    CREATE TABLE test_child (id INTEGER PRIMARY KEY, parent_id INTEGER NOT NULL REFERENCES test_parent(id) ON DELETE CASCADE, note TEXT);
  `);

  const inserted = await db.prepare("INSERT INTO test_parent (name, score, data, flag, big) VALUES (?, ?, ?, ?, ?) RETURNING id")
    .bind("Ana ₱ 'quote'", 12.5, new Uint8Array([0, 1, 254, 255]), true, 9007199254740991).first();
  check("RETURNING gives the new id", inserted && inserted.id === 1, JSON.stringify(inserted));

  const row = await db.prepare("SELECT * FROM test_parent WHERE id = ?").bind(1).first();
  check("text, float, boolean and big integer come back as stored",
    row.name === "Ana ₱ 'quote'" && row.score === 12.5 && row.flag === 1 && row.big === 9007199254740991, JSON.stringify(row));
  const blob = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : null;
  check("a blob comes back as an ArrayBuffer with the same bytes", blob && blob.join(",") === "0,1,254,255");
  check("first(column) gives one value", await db.prepare("SELECT name FROM test_parent WHERE id = ?1 OR id = ?1").bind(1).first("name") === "Ana ₱ 'quote'");
  check("first() with no row gives null", await db.prepare("SELECT * FROM test_parent WHERE id = ?").bind(99).first() === null);

  const run = await db.prepare("UPDATE test_parent SET score = ? WHERE id = ?").bind(null, 1).run();
  check("run() reports changes", run.success === true && run.meta.changes === 1, JSON.stringify(run.meta));
  const select = await db.prepare("SELECT * FROM test_parent").all();
  check("all() gives results, and a SELECT changes nothing", select.results.length === 1 && select.meta.changes === 0, JSON.stringify(select.meta));

  const batch = await db.batch([
    db.prepare("INSERT INTO test_child (parent_id, note) VALUES (?, ?)").bind(1, "a"),
    db.prepare("INSERT INTO test_child (parent_id, note) VALUES (?, ?)").bind(1, "b"),
    db.prepare("SELECT COUNT(*) AS n FROM test_child")
  ]);
  check("batch() runs in order and gives each result", batch.length === 3 && batch[2].results[0].n === 2 && batch[0].meta.changes === 1, JSON.stringify(batch.map(r => r.results)));

  const unique = await rejects(db.batch([
    db.prepare("INSERT INTO test_parent (name) VALUES (?)").bind("Ben"),
    db.prepare("INSERT INTO test_parent (name) VALUES (?)").bind("Ana ₱ 'quote'")
  ]), /UNIQUE constraint failed: test_parent\.name/);
  check("a failing batch throws SQLite's UNIQUE message (src/app.js matches on it)", unique === true, unique);
  check("…and nothing in that batch is kept", await db.prepare("SELECT COUNT(*) AS n FROM test_parent WHERE name = ?").bind("Ben").first("n") === 0);

  const orphan = await rejects(db.prepare("INSERT INTO test_child (parent_id) VALUES (?)").bind(42).run(), /FOREIGN KEY constraint failed/);
  check("foreign keys are enforced on a single statement", orphan === true, orphan);
  const orphanBatch = await rejects(db.batch([db.prepare("INSERT INTO test_child (parent_id) VALUES (?)").bind(42)]), /FOREIGN KEY constraint failed/);
  check("foreign keys are enforced inside a batch", orphanBatch === true, orphanBatch);

  await db.prepare("DELETE FROM test_parent WHERE id = ?").bind(1).run();
  check("ON DELETE CASCADE removes the children", await db.prepare("SELECT COUNT(*) AS n FROM test_child").first("n") === 0);

  const undef = await rejects(Promise.resolve().then(() => db.prepare("SELECT ?").bind(undefined)), /D1_TYPE_ERROR/);
  check("binding undefined fails, as on D1", undef === true, undef);

  await db.batch([
    db.prepare("INSERT INTO test_parent (id, name) VALUES (?, ?)").bind(5, "Cy"),
    db.prepare("INSERT INTO test_child (parent_id, note) VALUES (?, ?)").bind(5, "kept")
  ]);
  await db.script("DROP TABLE test_parent;");
  const kept = await db.prepare("SELECT COUNT(*) AS n FROM test_child").first("n");
  check("script() runs with foreign keys off (a migration's DROP TABLE cascades nothing)", kept === 1, `children left: ${kept}`);
  const failedScript = await rejects(db.script("BEGIN; INSERT INTO test_child (id, parent_id) VALUES (900, 5); INSERT INTO nowhere VALUES (1); COMMIT;"), /no such table/);
  check("a failing script() throws", failedScript === true, failedScript);
  check("…and its unfinished transaction is undone", await db.prepare("SELECT COUNT(*) AS n FROM test_child WHERE id = 900").first("n") === 0);
  await db.script("DROP TABLE IF EXISTS test_child;");
}

const dir = mkdtempSync(join(tmpdir(), "ledgerly-db-test-"));
try {
  await suite("Local SQLite file (npm run dev)", new D1Database(new LocalSqliteEngine(join(dir, "local.db"))));

  const standInFile = join(dir, "turso-stand-in.db");
  new DatabaseSync(standInFile).close();
  const server = await startStandIn(standInFile, "test-token");
  try {
    const { port } = server.address();
    await suite("Turso protocol (hrana.js) against the stand-in server", new D1Database(new HranaEngine(`http://127.0.0.1:${port}`, "test-token")));
    const denied = await rejects(new D1Database(new HranaEngine(`http://127.0.0.1:${port}`, "wrong")).prepare("SELECT 1").all(), /HTTP 401/);
    check("a wrong token is refused", denied === true, denied);
  } finally {
    server.close();
  }

  if (arg("env", "")) {
    loadSettings();
    if (!/^(libsql|https):/.test(process.env.LEDGERLY_DB_URL || "")) throw new Error("LEDGERLY_DB_URL is not a Turso database.");
    await suite(`Real Turso database ${process.env.LEDGERLY_DB_URL}`, new D1Database(new HranaEngine(process.env.LEDGERLY_DB_URL, process.env.LEDGERLY_DB_TOKEN)));
  }
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows keeps the open file; the OS temp cleanup removes it */ }
}

console.log(`\n${passed}/${passed + failed} database checks passed`);
if (failed) process.exit(1);
