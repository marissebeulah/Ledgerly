// Opens a database under Node (local server and scripts): file:… is a SQLite
// file on this computer, libsql://… or https://… a Turso database.
import { HranaEngine } from "./hrana.js";
import { LocalSqliteEngine } from "./sqlite-local.js";

export function openDatabase(url, token) {
  if (!url) throw new Error("No database URL set.");
  if (url.startsWith("file:")) return new LocalSqliteEngine(url);
  return new HranaEngine(url, token);
}
