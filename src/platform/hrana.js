// A Turso (libSQL) database over its HTTP API, Hrana's /v2/pipeline:
// https://docs.turso.tech/sdk/http/reference
//
// Every call is one HTTP request: one connection on the server, which first
// turns foreign keys on (SQLite and Turso leave them off; D1, which this app
// was written for, enforces them, and the schema relies on ON DELETE CASCADE),
// then runs the statement or the batch, then closes. PRAGMA foreign_keys does
// nothing inside a transaction, so it must come first on the same connection.

function toBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function encodeValue(value) {
  if (value === null) return { type: "null" };
  if (typeof value === "bigint") return { type: "integer", value: value.toString() };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { type: "integer", value: String(value) } : { type: "float", value };
  }
  if (typeof value === "string") return { type: "text", value };
  const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  return { type: "blob", base64: toBase64(bytes) };
}

function decodeValue(value) {
  switch (value.type) {
    case "null": return null;
    case "integer": {
      const number = Number(value.value);
      return Number.isSafeInteger(number) ? number : BigInt(value.value);
    }
    case "float": return Number(value.value);
    case "text": return value.value;
    case "blob": return fromBase64(value.base64);
    default: throw new Error(`Unknown value type from the database: ${value.type}`);
  }
}

function decodeResult(result) {
  return {
    columns: result.cols.map((col, index) => col.name ?? String(index)),
    rows: result.rows.map(row => row.map(decodeValue)),
    changes: Number(result.affected_row_count || 0),
    lastRowId: result.last_insert_rowid == null ? null : Number(result.last_insert_rowid),
    rowsRead: Number(result.rows_read || 0),
    rowsWritten: Number(result.rows_written || 0),
    duration: Number(result.query_duration_ms || 0)
  };
}

function databaseError(error) {
  const message = error?.message || "Database error";
  const wrapped = new Error(message.startsWith("D1_") ? message : `D1_ERROR: ${message}`);
  wrapped.code = error?.code || null;
  return wrapped;
}

const stmt = (sql, args = []) => ({ sql, args: args.map(encodeValue), want_rows: true });

export class HranaEngine {
  // url: libsql://name-org.turso.io (or https://…); token: a database token.
  constructor(url, token, { fetch: fetchImpl = globalThis.fetch } = {}) {
    if (!url) throw new Error("No database URL set (LEDGERLY_DB_URL).");
    this.endpoint = `${url.replace(/^libsql:\/\//, "https://").replace(/\/+$/, "")}/v2/pipeline`;
    this.token = token;
    this.fetch = fetchImpl;
  }

  async pipeline(requests) {
    const response = await this.fetch(this.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {})
      },
      body: JSON.stringify({ baton: null, requests: [...requests, { type: "close" }] })
    });
    const text = await response.text();
    if (!response.ok) throw databaseError({ message: `Database HTTP ${response.status}: ${text.slice(0, 300)}` });
    const body = JSON.parse(text);
    return body.results.map(result => {
      if (result.type === "error") throw databaseError(result.error);
      return result.response;
    });
  }

  async execute(sql, args = []) {
    const [, response] = await this.pipeline([
      { type: "execute", stmt: stmt("PRAGMA foreign_keys = ON") },
      { type: "execute", stmt: stmt(sql, args) }
    ]);
    return decodeResult(response.result);
  }

  // BEGIN, then each statement only if the one before it succeeded, then
  // COMMIT; ROLLBACK if COMMIT did not run. The first error is thrown.
  async batch(statements) {
    const steps = [{ stmt: stmt("BEGIN IMMEDIATE") }];
    statements.forEach(({ sql, args }) => {
      steps.push({ condition: { type: "ok", step: steps.length - 1 }, stmt: stmt(sql, args) });
    });
    const commit = steps.length;
    steps.push({ condition: { type: "ok", step: commit - 1 }, stmt: stmt("COMMIT") });
    steps.push({ condition: { type: "not", cond: { type: "ok", step: commit } }, stmt: stmt("ROLLBACK") });

    const [, response] = await this.pipeline([
      { type: "execute", stmt: stmt("PRAGMA foreign_keys = ON") },
      { type: "batch", batch: { steps } }
    ]);
    const { step_results: results, step_errors: errors } = response.result;
    const failed = errors.slice(0, commit + 1).find(Boolean);
    if (failed) throw databaseError(failed);
    if (!results[commit]) throw databaseError({ message: "The transaction did not commit." });
    return results.slice(1, commit).map(decodeResult);
  }

  // A whole SQL file (migrations, imports, backups), one connection.
  async script(sql, { foreignKeys = false } = {}) {
    await this.pipeline([
      { type: "execute", stmt: stmt(`PRAGMA foreign_keys = ${foreignKeys ? "ON" : "OFF"}`) },
      { type: "sequence", sql }
    ]);
  }
}
