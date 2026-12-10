// Builds mobile/www, the web content packed into the Android app: a copy of
// public/ (the same files the website serves) plus native.js, loaded before
// app.js. Run before `cap sync`; npm run sync and npm run apk do it for you.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const mobile = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicDir = join(mobile, "..", "public");
const www = join(mobile, "www");
const { apiBase } = JSON.parse(readFileSync(join(mobile, "ledgerly.config.json"), "utf8"));

if (!/^https:\/\/[^/]+$/.test(apiBase || "")) {
  throw new Error(`ledgerly.config.json: apiBase must be https://host with no trailing slash, got ${apiBase}`);
}

// Files that only matter to the website's hosting.
const SKIP = new Set(["_headers", "_redirects"]);

rmSync(www, { recursive: true, force: true });
cpSync(publicDir, www, {
  recursive: true,
  filter: source => !SKIP.has(source.slice(publicDir.length + 1).replace(/\\/g, "/"))
});

// Android's packager unzips every asset named *.gz and drops the ".gz", so the
// screenshot reader's eng.traineddata.gz would be missing under that name.
// Unzip it here instead; app.js asks for the plain file in the app (gzip: false).
const langGz = join(www, "vendor", "tesseract", "lang", "eng.traineddata.gz");
writeFileSync(langGz.slice(0, -3), gunzipSync(readFileSync(langGz)));
rmSync(langGz);

const native = readFileSync(join(mobile, "native.js"), "utf8").replace("__API_BASE__", apiBase);
writeFileSync(join(www, "native.js"), native);

const indexPath = join(www, "index.html");
const index = readFileSync(indexPath, "utf8");
const firstScript = index.indexOf("<script src=");
if (firstScript < 0) throw new Error("index.html: no <script src=> found to put native.js before");
writeFileSync(indexPath, index.slice(0, firstScript) + '<script src="/native.js"></script>\n  ' + index.slice(firstScript));

const version = readFileSync(join(www, "app.js"), "utf8").match(/APP_VERSION\s*=\s*"(\d+)\.(\d+)\.(\d+)"/);
if (!version) throw new Error("public/app.js: APP_VERSION must look like 2.16.2");
if (!existsSync(join(www, "vendor", "tesseract", "tesseract.min.js"))) throw new Error("vendor/tesseract is missing from public/");

// The APK carries the app's version: 2.16.2 is versionName "2.16.2" and
// versionCode 21602, which Android needs to go up for an update to install.
const gradlePath = join(mobile, "android", "app", "build.gradle");
if (existsSync(gradlePath)) {
  const [, major, minor, patch] = version.map(Number);
  const gradle = readFileSync(gradlePath, "utf8")
    .replace(/versionCode \d+/, `versionCode ${major * 10000 + minor * 100 + patch}`)
    .replace(/versionName "[^"]*"/, `versionName "${major}.${minor}.${patch}"`);
  writeFileSync(gradlePath, gradle);
}
console.log(`www built: Ledgerly ${version.slice(1).join(".")}, API ${apiBase}`);
