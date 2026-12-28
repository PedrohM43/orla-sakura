import fs from "node:fs";
import { dictionary } from "@zxcvbn-ts/language-common";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { icons, coast } from "./scene.mjs";
import { baseRules, strictRules, aggressiveRules } from "../shields/policy.ts";
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
fs.mkdirSync("dist/rules", { recursive: true });
await icons();
// Only the local defensive check uses these fingerprints. Never store a user guess.
const weak = Array.from(
  new Set(
    dictionary["passwords-common"].map((p) =>
      createHash("sha256").update(p.toLowerCase()).digest("hex").slice(0, 32),
    ),
  ),
).sort();
fs.writeFileSync("dist/rules/weak.bin", Buffer.from(weak.join(""), "hex"));
fs.mkdirSync("dist/model", { recursive: true });
for (const file of [
  "translator-worker.js",
  "bergamot-translator-worker.js",
  "bergamot-translator-worker.wasm",
]) {
  fs.copyFileSync(
    "node_modules/@browsermt/bergamot-translator/worker/" + file,
    "dist/model/" + file,
  );
}
function fileDigest(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}
for (const [file, { sha256 }] of Object.entries(
  JSON.parse(fs.readFileSync("extensions/model/en-pt.json")),
)) {
  const src = "extensions/model/" + file,
    dest = "dist/model/" + file;
  if (fileDigest(src) !== sha256) throw Error("Modelo corrompido: " + file);
  if (!fs.existsSync(dest) || fileDigest(dest) !== sha256)
    fs.copyFileSync(src, dest);
}
if (
  !fs.existsSync("dist/coast.png") ||
  fs.statSync("scripts/scene.mjs").mtimeMs >
    fs.statSync("dist/coast.png").mtimeMs
)
  coast();
fs.copyFileSync("assets/mark.svg", "dist/mark.svg");
fs.copyFileSync("assets/sakura.png", "dist/sakura.png");
fs.copyFileSync("assets/luar.png", "dist/luar.png");
for (const font of ["inter", "manrope"])
  fs.copyFileSync(
    "node_modules/@fontsource-variable/" +
      font +
      "/files/" +
      font +
      "-latin-wght-normal.woff2",
    "dist/" + font + ".woff2",
  );
run("cargo", [
  "run",
  "--locked",
  "--release",
  "--bin",
  "orla-filter",
  "--",
  "dist/rules",
]);
const manifest = JSON.parse(fs.readFileSync("extensions/manifest.json"));
manifest.key = JSON.parse(fs.readFileSync("extensions/identity.json")).key;
manifest.declarative_net_request = {
  rule_resources: [
    "base",
    "ads",
    "privacy",
    "threat",
    "strict",
    "aggressive",
  ].map((id) => ({
    id,
    enabled: !["strict", "aggressive"].includes(id),
    path: "rules/" + id + ".json",
  })),
};
for (const [id, rules] of Object.entries({
  base: baseRules,
  strict: strictRules,
  aggressive: aggressiveRules,
}))
  fs.writeFileSync(
    "dist/rules/" + id + ".json",
    JSON.stringify(rules.map((rule, i) => ({ ...rule, id: i + 1 }))),
  );
fs.writeFileSync("dist/manifest.json", JSON.stringify(manifest, null, 2));
await build({
  entryPoints: [
    "core/worker.ts",
    "core/content.ts",
    "core/gestures.ts",
    "core/reader.ts",
    "shields/fingerprint.ts",
    "shields/strict.ts",
    "ui/app.tsx",
  ],
  bundle: true,
  minify: true,
  legalComments: "eof",
  target: "chrome155",
  format: "iife",
  outdir: "dist",
  entryNames: "[name]",
  define: { "process.env.NODE_ENV": '"production"' },
  jsx: "automatic",
});
for (const view of ["index", "panel", "rail"])
  fs.writeFileSync(
    "dist/" + view + ".html",
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${view === "index" ? "Nova aba" : "Painel"} · Orla</title><link rel="icon" href="icon32.png"><link rel="stylesheet" href="style.css"><script defer src="app.js"></script></head><body><div id="app"></div></body></html>`,
  );
fs.writeFileSync(
  "dist/style.css",
  ["style", "sakura", "muse"]
    .map((f) => fs.readFileSync("ui/" + f + ".css", "utf8"))
    .join("\n"),
);
fs.copyFileSync("shields/lists/README.md", "dist/rules/NOTICE.txt");
run("cargo", [
  "build",
  "--locked",
  "--release",
  "--bin",
  "Orla",
  "--bin",
  "orla-update",
  "--bin",
  "orla-muse",
]);
console.log("Orla compilado.");
