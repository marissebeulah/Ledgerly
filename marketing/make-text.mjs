// Writes copy/ledgerly-copy-<lang>.txt from copy-data.js.  Run: node marketing/make-text.mjs
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const dir = dirname(fileURLToPath(import.meta.url)), window = {};
new Function("window", readFileSync(join(dir, "copy-data.js"), "utf8"))(window);
const C = window.LEDGERLY_COPY;
mkdirSync(join(dir, "copy"), { recursive: true });
for (const { id: l, name } of C.langs) {
  const L = C.labels[l], p = C.pricing[l], rule = t => `\n\n== ${t} ==\n`;
  const out = [`LEDGERLY COPY (${name})`,
    rule(L.headlines) + C.headlines[l].join("\n"),
    rule(L.bio) + C.bio[l],
    rule(L.landing) + C.intro[l],
    `\n${L.how}\n` + C.steps[l].map((s, i) => `${i + 1}. ${s}`).join("\n"),
    `\n${L.features}\n` + C.features[l].map(([a, b]) => `• ${a}: ${b}`).join("\n"),
    `\n${L.pricing}\n${p.trial}\n` + p.plans.map(([a, b]) => `${a}: ${b}`).join("\n") + `\n${p.note}`,
    `\n${L.faq}\n` + C.faq[l].map(([q, a]) => `${q}\n${a}`).join("\n\n"),
    rule(L.facebook) + C.facebook[l],
    rule(L.short) + C.short[l] + "\n\n" + C.hashtags,
    rule(L.captions) + C.captions[l].map((c, i) => `${C.captions.at[i]}  ${c}`).join("\n"),
    rule(L.snapshots) + C.snapshots.map(s => `snapshots/ledgerly-${s.file}: ${s[l]}`).join("\n"),
    rule(L.disclaimer) + C.disclaimer[l]].join("\n");
  writeFileSync(join(dir, "copy", `ledgerly-copy-${l}.txt`), out + "\n");
}
console.log("wrote", C.langs.map(l => l.id).join(", "));
