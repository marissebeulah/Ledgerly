// Writes the three code emails (sign-up, sign-in, password reset) with sample
// details to .data/email-previews/, as .html to open in a browser and .txt
// for the text-only version, to check the design without sending anything.
//   npm run preview:emails
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { codeEmail } from "../src/platform/email-template.js";

const folder = resolve(".data/email-previews");
mkdirSync(folder, { recursive: true });

for (const purpose of ["verify", "login", "reset"]) {
  const { subject, html, text } = codeEmail(purpose, {
    code: "482 917",
    name: "Maria Santos",
    email: "maria@example.com",
    expiresMinutes: 15,
    device: "Chrome on Android",
    siteUrl: "https://ledgerly-pos.netlify.app"
  });
  writeFileSync(resolve(folder, `${purpose}.html`), html);
  writeFileSync(resolve(folder, `${purpose}.txt`), `Subject: ${subject}\n\n${text}\n`);
  console.log(`${subject}\n  ${resolve(folder, `${purpose}.html`)}`);
}
