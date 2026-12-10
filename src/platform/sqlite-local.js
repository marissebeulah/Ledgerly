// A SQLite file on this computer, for local development and tests (Node's
// built-in node:sqlite; not used on the hosted server, which uses Turso).
// Foreign keys are on, as on D1 and on Turso through hrana.js.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

function toParam(value) {
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return value;
}

function toValue(value) {
  if (value instanceof Uint8Array) return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
  return value;
}

export class LocalSqliteEngine {
  // path: a file path, or "file:./.data/ledgerly.db".
  constructor(path) {
    const file = path.replace(/^file:/, "");
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.counters = this.db.prepare("SELECT total_changes() AS total, last_insert_rowid() AS id");
  }

  run(sql, args) {
    const before = this.counters.get().total;
    const statement = this.db.prepare(sql);
    const columns = statement.columns().map(column => column.name);
    const params = args.map(toParam);
    let rows = [];
    if (columns.length) {
      statement.setReturnArrays?.(true);
      rows = statement.all(...params);
      if (rows.length && !Array.isArray(rows[0])) rows = rows.map(row => columns.map(column => row[column]));
    } else {
      statement.run(...params);
    }
    const { total, id } = this.counters.get();
    const changes = total - before;
    return { columns, rows: rows.map(row => row.map(toValue)), changes, lastRowId: changes ? id : null };
  }

  async execute(sql, args = []) {
    return this.run(sql, args);
  }

  async batch(statements) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const results = statements.map(({ sql, args }) => this.run(sql, args));
      this.db.exec("COMMIT");
      return results;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async script(sql, { foreignKeys = false } = {}) {
    this.db.exec(`PRAGMA foreign_keys = ${foreignKeys ? "ON" : "OFF"}`);
    try {
      this.db.exec(sql);
    } catch (error) {
      // Like a closed Turso connection: an unfinished transaction is undone.
      if (this.db.isTransaction) this.db.exec("ROLLBACK");
      throw error;
    } finally {
      this.db.exec("PRAGMA foreign_keys = ON");
    }
  }
}
