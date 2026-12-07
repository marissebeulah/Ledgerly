// The env src/app.js reads, on Netlify: settings from the site's environment
// variables, databases on Turso over HTTP. Built once per function instance,
// on its first request, and reused while the instance stays warm.
import { buildEnv } from "./env.js";
import { HranaEngine } from "./hrana.js";

let env = null;

export function hostedEnv() {
  env ||= buildEnv({
    getVar: name => process.env[name],
    openDatabase: (url, token) => new HranaEngine(url, token),
    // Netlify's CDN serves public/; the function only answers /api/* and
    // /share-target, so it never reads a static file.
    readFile: async () => null
  });
  return env;
}
