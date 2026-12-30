import { bundleInterface } from "./bundle.mjs";
import fs from "node:fs";
import { dictionary } from "@zxcvbn-ts/language-common";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { icons, coast } from "./scene.mjs";
import { sourceCommit } from "./revision.mjs";
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
function requireTool(command, args, help) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    windowsHide: true,
  });
  if (result.status !== 0 || !result.stdout?.trim()) {
    console.error("Orla · " + help);
    process.exit(1);
  }
}
requireTool(
  "cargo",
  ["--version"],
  "Cargo indisponível. Instale o Rust estável com Cargo e suporte à edição 2024. Reabra o terminal e confira com cargo --version.",
);
requireTool(
  "rustc",
  ["--version"],
  "Compilador Rust indisponível. Instale a ferramenta estável e confira com rustc --version.",
);
if (process.platform === "win32")
  requireTool(
    "dotnet",
    ["--list-sdks"],
    "Instale o SDK do .NET 8 ou superior para compilar o painel do Windows. Confira com dotnet --list-sdks.",
  );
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
run("cargo", [
  "run",
  "--locked",
  "--release",
  "--bin",
  "orla-filter",
  "--",
  "dist/rules",
]);
if (process.platform === "win32") {
  const commit = sourceCommit();
  run("dotnet", [
    "publish",
    "native/panel/Orla.Painel.csproj",
    "-c",
    "Release",
    "--self-contained",
    "false",
    "-p:RestoreLockedMode=true",
    commit
      ? "-p:SourceRevisionId=" + commit
      : "-p:IncludeSourceRevisionInInformationalVersion=false",
    "-o",
    "target/panel-win",
  ]);
}
await bundleInterface("dist");
run(process.platform === "win32" ? "python" : "python3", [
  "scripts/prepare-ublock.py",
  "dist/ublock",
]);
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
