// Local development server under Node: npm run dev (reads .env).
// With no LEDGERLY_DB_URL set, the data is in .data/ledgerly.db on this
// computer; set it (and LEDGERLY_DB_TOKEN) to use a Turso database instead.
//
//   npm run dev                      http://127.0.0.1:8787
//   node src/node.js --nightly       run the nightly job once, then exit
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { serve } from "@hono/node-server";
import { app, runNightly } from "./app.js";
import { buildEnv, requestEnv } from "./platform/env.js";
import { openDatabase } from "./platform/open-node.js";

if (existsSync(".env")) process.loadEnvFile(".env");

const publicDir = new URL("../public/", import.meta.url);
const defaults = {
  LEDGERLY_DB_URL: "file:./.data/ledgerly.db",
  BACKUP_DB_URL: "file:./.data/ledgerly-backups.db"
};

const env = buildEnv({
  getVar: name => process.env[name] ?? defaults[name],
  openDatabase,
  readFile: async path => {
    try {
      return new Uint8Array(await readFile(new URL(path.split("/").map(encodeURIComponent).join("/"), publicDir)));
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "EISDIR") return null;
      throw error;
    }
  }
});

if (process.argv.includes("--nightly")) {
  await runNightly(env);
} else {
  const port = Number(process.env.PORT || 8787);
  serve({
    fetch: (request, bindings) => app.fetch(request, requestEnv(env, bindings?.incoming?.socket?.remoteAddress)),
    port,
    hostname: process.env.HOST || "127.0.0.1"
  }, info => console.log(`Ledgerly on http://${info.address}:${info.port} (database ${process.env.LEDGERLY_DB_URL || defaults.LEDGERLY_DB_URL})`));
}
