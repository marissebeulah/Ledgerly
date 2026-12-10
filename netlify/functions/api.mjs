// Ledgerly's server on Netlify: every /api/* request, and the installed app's
// /share-target fallback, runs src/app.js. Everything else is a file in
// public/, which Netlify's CDN serves with the headers in public/_headers.
import { app } from "../../src/app.js";
import { requestEnv } from "../../src/platform/env.js";
import { hostedEnv } from "../../src/platform/netlify.js";

// context.ip is the caller's address as Netlify's edge saw it, not a header
// the caller can set.
export default (request, context) => app.fetch(request, requestEnv(hostedEnv(), context?.ip));

export const config = {
  path: ["/api/*", "/share-target"]
};
