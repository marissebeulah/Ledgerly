// The nightly job (src/app.js runNightly): back up every store into BACKUP_DB
// and delete expired sign-in sessions. 18:00 UTC is 02:00 in Manila. Netlify
// runs scheduled functions in UTC, for published deploys only; the site's
// Functions page has a "Run now" button.
import { runNightly } from "../../src/app.js";
import { hostedEnv } from "../../src/platform/netlify.js";

export default async () => {
  await runNightly(hostedEnv());
  return new Response("ok");
};

export const config = {
  schedule: "0 18 * * *"
};
