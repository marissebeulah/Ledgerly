// Shared by the database scripts: settings, opening a database, and running
// big SQL files in pieces.
//
// Settings come from .env, or with --env NAME from .env.NAME, e.g.
//   npm run db:migrate -- --env turso      (reads .env.turso)
// Both files are ignored by git: they hold database tokens.
import { existsSync } from "node:fs";
import { openDatabase } from "../../src/platform/open-node.js";
import { D1Database } from "../../src/platform/d1.js";

export function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

export function loadSettings() {
  const name = arg("env", "");
  const file = name ? `.env.${name}` : ".env";
  if (existsSync(file)) process.loadEnvFile(file);
  else if (name) throw new Error(`${file} not found.`);
  return file;
}

// which: "main" (LEDGERLY_DB_*) or "backup" (BACKUP_DB_*). Without settings,
// the local development files that npm run dev uses.
export function open(which = "main") {
  const [urlName, tokenName, fallback] = which === "backup"
    ? ["BACKUP_DB_URL", "BACKUP_DB_TOKEN", "file:./.data/ledgerly-backups.db"]
    : ["LEDGERLY_DB_URL", "LEDGERLY_DB_TOKEN", "file:./.data/ledgerly.db"];
  const url = process.env[urlName] || fallback;
  return { url, db: new D1Database(openDatabase(url, process.env[tokenName])) };
}

// Splits SQL text into statements at semicolons outside quotes and comments.
// (Ledgerly's schema has no triggers, whose bodies hold semicolons.)
export function splitSql(text) {
  const statements = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (char === "'" || char === '"' || char === "`") {
      i++;
      while (i < text.length) {
        if (text[i] === char) {
          if (text[i + 1] === char) i += 2;
          else break;
        } else i++;
      }
      i++;
    } else if (char === "-" && text[i + 1] === "-") {
      const end = text.indexOf("\n", i);
      i = end === -1 ? text.length : end + 1;
    } else if (char === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end === -1 ? text.length : end + 2;
    } else if (char === ";") {
      const statement = text.slice(start, i + 1).trim();
      if (statement !== ";") statements.push(statement);
      start = ++i;
    } else i++;
  }
  const rest = text.slice(start).trim();
  if (rest && !/^(--[^\n]*\n?|\s)*$/.test(rest)) statements.push(rest.endsWith(";") ? rest : `${rest};`);
  return statements;
}

// Whether a statement is only comments.
function isEmpty(statement) {
  return !statement.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/;/g, "").trim();
}

// Runs a SQL file. Its own BEGIN/COMMIT and foreign-key pragmas are dropped:
// a file that fits in one piece runs as one transaction, and a bigger one in
// pieces of about 2 MB (each its own transaction), with foreign keys off as
// for a replay into an empty or emptied database.
export async function runSqlFile(db, text, { pieceChars = 2_000_000, skip = () => false } = {}) {
  const statements = splitSql(text).filter(statement =>
    !isEmpty(statement) &&
    !/^(--[^\n]*\n|\s)*(BEGIN( TRANSACTION)?|COMMIT|END( TRANSACTION)?)\s*;$/i.test(statement) &&
    !/^(--[^\n]*\n|\s)*PRAGMA\s+(foreign_keys|defer_foreign_keys)\b/i.test(statement) &&
    !skip(statement));
  const pieces = [];
  let current = [];
  let size = 0;
  for (const statement of statements) {
    if (size + statement.length > pieceChars && current.length) {
      pieces.push(current);
      current = [];
      size = 0;
    }
    current.push(statement);
    size += statement.length + 1;
  }
  if (current.length) pieces.push(current);
  for (const [index, piece] of pieces.entries()) {
    await db.script(`BEGIN;\n${piece.join("\n")}\nCOMMIT;`);
    if (pieces.length > 1) console.log(`  piece ${index + 1}/${pieces.length} done`);
  }
  return { statements: statements.length, pieces: pieces.length };
}

export async function userTables(db) {
  const { results } = await db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name NOT LIKE 'libsql\\_%' ESCAPE '\\' ORDER BY name"
  ).all();
  return results.map(row => row.name);
}
