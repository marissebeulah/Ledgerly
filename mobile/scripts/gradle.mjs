// Runs the Android Gradle build (e.g. `node scripts/gradle.mjs assembleDebug`)
// with Java 21 and the Android SDK. Set JAVA_HOME and ANDROID_HOME to use other
// installs; the defaults are the portable ones described in mobile/README.md.
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const android = join(dirname(fileURLToPath(import.meta.url)), "..", "android");
const javaHome = process.env.JAVA_HOME || "D:/Android/jdk21";
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "D:/Android/sdk";

for (const [name, path] of [["JAVA_HOME", javaHome], ["ANDROID_HOME", sdk]]) {
  if (!existsSync(path)) throw new Error(`${name} not found at ${path}. See mobile/README.md.`);
}
// local.properties is ignored by git: it only tells Gradle where this machine's SDK is.
writeFileSync(join(android, "local.properties"), `sdk.dir=${sdk.replaceAll("\\", "/")}\n`);

// A full path: Windows may be set not to run programs from the current folder.
const gradlew = join(android, process.platform === "win32" ? "gradlew.bat" : "gradlew");
const result = spawnSync(`"${gradlew}"`, process.argv.slice(2), {
  cwd: android,
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, JAVA_HOME: javaHome, ANDROID_HOME: sdk }
});
process.exit(result.status ?? 1);
