// Builds the env object src/app.js reads (c.env), from environment variables:
//
//   LEDGERLY_DB_URL, LEDGERLY_DB_TOKEN     the main database (Turso)
//   BACKUP_DB_URL, BACKUP_DB_TOKEN         the nightly-backup database (Turso)
//   PRODUCTION                             "1" blocks the seed demo account
//   ADMIN_EMAILS                           comma-separated; see src/app.js
//   SMTP_USER, SMTP_PASS                   Gmail address and app password that
//                                          send sign-in codes; see src/app.js
//   SMTP_HOST, SMTP_PORT, EMAIL_FROM       optional: another server, a sender
//   UTC_OFFSET_MINUTES                     the stores' time zone (default Manila)
//
// openDatabase(url, token) is supplied by the host entry, so the hosted server
// never loads Node's SQLite and local development needs no Turso account.
import { createAssets } from "./assets.js";
import { D1Database } from "./d1.js";
import { createRateLimiter } from "./rate-limit.js";

const PASSED_THROUGH = [
  "PRODUCTION", "ADMIN_EMAILS", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "EMAIL_FROM", "UTC_OFFSET_MINUTES"
];

export function buildEnv({ getVar, openDatabase, readFile }) {
  const env = {
    DB: new D1Database(openDatabase(getVar("LEDGERLY_DB_URL"), getVar("LEDGERLY_DB_TOKEN"))),
    ASSETS: createAssets(readFile),
    AUTH_LIMITER: createRateLimiter()
  };
  if (getVar("BACKUP_DB_URL")) {
    env.BACKUP_DB = new D1Database(openDatabase(getVar("BACKUP_DB_URL"), getVar("BACKUP_DB_TOKEN")));
  }
  for (const name of PASSED_THROUGH) {
    const value = getVar(name);
    if (value !== undefined && value !== "") env[name] = value;
  }
  return env;
}

// The env for one request: the shared env plus the caller's IP address, taken
// from the connection by the host entry (never from a header the caller sets).
export function requestEnv(env, clientIp) {
  return { ...env, CLIENT_IP: clientIp || "unknown" };
}
