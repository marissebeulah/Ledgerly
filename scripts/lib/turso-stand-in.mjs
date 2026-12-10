// A stand-in Turso server for tests: Hrana over HTTP (JSON, /v2/pipeline),
// built from Turso's published spec, storing data in a SQLite file. Like
// Turso, every HTTP request gets a new connection with foreign keys off.
// Used by scripts/test-db.mjs and scripts/test-hosted.mjs.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";

function encode(value) {
  if (value === null || value === undefined) return { type: "null" };
  if (typeof value === "bigint") return { type: "integer", value: value.toString() };
  if (typeof value === "number") return Number.isInteger(value) ? { type: "integer", value: String(value) } : { type: "float", value };
  if (typeof value === "string") return { type: "text", value };
  return { type: "blob", base64: Buffer.from(value).toString("base64") };
}
function decode(value) {
  switch (value.type) {
    case "null": return null;
    case "integer": return BigInt(value.value);
    case "float": return value.value;
    case "text": return value.value;
    case "blob": return Buffer.from(value.base64, "base64");
    default: throw new Error(`bad value type ${value.type}`);
  }
}
function runStmt(db, stmt) {
  const before = db.prepare("SELECT total_changes() AS t").get().t;
  const statement = db.prepare(stmt.sql);
  statement.setReadBigInts(true);
  const columns = statement.columns();
  const args = (stmt.args || []).map(decode);
  const rows = columns.length ? statement.all(...args) : (statement.run(...args), []);
  const after = db.prepare("SELECT total_changes() AS t, last_insert_rowid() AS id").get();
  return {
    cols: columns.map(column => ({ name: column.name, decltype: column.type })),
    rows: rows.map(row => columns.map(column => encode(row[column.name]))),
    affected_row_count: after.t - before,
    last_insert_rowid: String(after.id)
  };
}
function evalCond(cond, outcomes) {
  switch (cond.type) {
    case "ok": return outcomes[cond.step] === "ok";
    case "error": return outcomes[cond.step] === "error";
    case "not": return !evalCond(cond.cond, outcomes);
    case "and": return cond.conds.every(item => evalCond(item, outcomes));
    case "or": return cond.conds.some(item => evalCond(item, outcomes));
    default: throw new Error(`bad condition ${cond.type}`);
  }
}
export function startStandIn(file, token) {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", chunk => { body += chunk; });
    req.on("end", () => {
      if (req.url !== "/v2/pipeline" || req.method !== "POST") { res.writeHead(404).end(); return; }
      if (req.headers.authorization !== `Bearer ${token}`) { res.writeHead(401).end("unauthorized"); return; }
      const db = new DatabaseSync(file, { enableForeignKeyConstraints: false }); // a new connection: foreign keys off, as on Turso
      const { requests } = JSON.parse(body);
      const results = requests.map(request => {
        try {
          if (request.type === "close") return { type: "ok", response: { type: "close" } };
          if (request.type === "execute") return { type: "ok", response: { type: "execute", result: runStmt(db, request.stmt) } };
          if (request.type === "sequence") { db.exec(request.sql); return { type: "ok", response: { type: "sequence" } }; }
          if (request.type === "batch") {
            const outcomes = [];
            const stepResults = [];
            const stepErrors = [];
            request.batch.steps.forEach((step, index) => {
              if (step.condition && !evalCond(step.condition, outcomes)) {
                outcomes[index] = "skipped"; stepResults[index] = null; stepErrors[index] = null; return;
              }
              try {
                stepResults[index] = runStmt(db, step.stmt); stepErrors[index] = null; outcomes[index] = "ok";
              } catch (error) {
                stepResults[index] = null; stepErrors[index] = { message: `SQLite error: ${error.message}`, code: "SQLITE_CONSTRAINT" }; outcomes[index] = "error";
              }
            });
            return { type: "ok", response: { type: "batch", result: { step_results: stepResults, step_errors: stepErrors } } };
          }
          throw new Error(`unsupported request ${request.type}`);
        } catch (error) {
          return { type: "error", error: { message: `SQLite error: ${error.message}` } };
        }
      });
      if (db.isTransaction) db.exec("ROLLBACK"); // a closed stream ends its transaction
      db.close();
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ baton: null, base_url: null, results }));
    });
  });
  return new Promise(resolve => server.listen(0, "127.0.0.1", () => resolve(server)));
}
