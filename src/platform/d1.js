// The database API src/app.js was written against (Cloudflare D1's):
//   db.prepare(sql).bind(...values).first(column?) / .all() / .run()
//   db.batch([statements])   all or nothing, in one transaction
//   db.exec(sql)             several statements, no values
// D1Database below gives that API to any engine that implements:
//   execute(sql, args)           one statement  -> result
//   batch([{ sql, args }])       a transaction  -> [result]
//   script(sql, { foreignKeys }) several statements
// where result is { columns, rows (arrays), changes, lastRowId }.
// Engines: hrana.js (Turso, over HTTP) and sqlite-local.js (a file, for
// local development). Both enforce foreign keys like D1 does.

// D1 refuses undefined (and other types it cannot store) instead of guessing.
export function checkValue(value) {
  if (value === undefined) throw new Error("D1_TYPE_ERROR: Type 'undefined' not supported for value 'undefined'");
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value === null || typeof value === "number" || typeof value === "bigint" || typeof value === "string") return value;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return value;
  throw new Error(`D1_TYPE_ERROR: Type '${typeof value}' not supported for value '${value}'`);
}

function toObjects(result) {
  return result.rows.map(row => {
    const object = {};
    result.columns.forEach((column, index) => { object[column] = row[index]; });
    return object;
  });
}

function toD1Result(result) {
  return {
    success: true,
    results: toObjects(result),
    meta: {
      changes: result.changes,
      last_row_id: result.lastRowId,
      changed_db: result.changes > 0,
      rows_read: result.rowsRead ?? 0,
      rows_written: result.rowsWritten ?? 0,
      duration: result.duration ?? 0
    }
  };
}

class D1Statement {
  constructor(engine, sql, args = []) {
    this.engine = engine;
    this.sql = sql;
    this.args = args;
  }

  bind(...values) {
    return new D1Statement(this.engine, this.sql, values.map(checkValue));
  }

  async all() {
    return toD1Result(await this.engine.execute(this.sql, this.args));
  }

  async run() {
    return this.all();
  }

  async first(column) {
    const { results } = await this.all();
    const row = results[0];
    if (!row) return null;
    if (column === undefined) return row;
    if (!(column in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`);
    return row[column];
  }

  async raw() {
    return (await this.engine.execute(this.sql, this.args)).rows;
  }
}

export class D1Database {
  constructor(engine) {
    this.engine = engine;
  }

  prepare(sql) {
    return new D1Statement(this.engine, sql);
  }

  async batch(statements) {
    if (!statements.length) return [];
    const results = await this.engine.batch(statements.map(statement => ({ sql: statement.sql, args: statement.args })));
    return results.map(toD1Result);
  }

  async exec(sql) {
    await this.engine.script(sql, { foreignKeys: true });
    return { count: 0, duration: 0 };
  }

  // For migrations and data imports: runs a whole SQL file with foreign keys
  // off, the way SQLite recommends for rebuilding tables.
  async script(sql, { foreignKeys = false } = {}) {
    return this.engine.script(sql, { foreignKeys });
  }
}
