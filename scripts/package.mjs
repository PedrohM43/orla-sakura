import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { fileURLToPath } from "node:url";
import { sourceCommit, verifyPanel } from "./revision.mjs";
process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const win = process.platform === "win32",
  mac = process.platform === "darwin";
const exe = win ? ".exe" : "";
const version = JSON.parse(fs.readFileSync("package.json")).version;
const commit = sourceCommit();
let runtime = win
  ? "chrome.exe"
  : mac
    ? "Chromium.app/Contents/MacOS/Chromium"
    : "chrome";
const config = JSON.parse(
  fs.readFileSync(
    process.platform === "linux" ? "core/linux.json" : "core/windows.json",
  ),
);
const option = (name) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : undefined;
const source = option("--source");
const compare = option("--compare-extension");
if (
  process.argv.includes("--compare-extension") &&
  (!compare || compare.startsWith("--"))
)
  throw Error("Supply an extension inventory or BUILD.json.");
const system = process.argv.includes("--system");
if (system && process.platform !== "linux")
  throw Error("--system requires Debian Chromium.");
if ([system, source, option("--runtime")].filter(Boolean).length > 1)
  throw Error("Choose one engine.");
for (const name of ["--source", "--runtime"])
  if (
    process.argv.includes(name) &&
    (!option(name) || option(name).startsWith("--"))
  )
    throw Error("Missing directory for " + name);
const distribution = process.argv.includes("--distribution");
if (
  distribution &&
  (!win ||
    system ||
    source ||
    option("--runtime") ||
    process.argv.includes("--sakura"))
)
  throw Error("--distribution selects the standalone Windows x64 build.");
const name = distribution
  ? "Orla-Windows-x64"
  : process.argv.includes("--sakura") &&
      !system &&
      !source &&
      !option("--runtime")
    ? "Orla-Sakura"
    : source
      ? "Orla-fork"
      : system
        ? "Orla-Debian"
        : option("--runtime")
          ? "Orla-custom"
          : "Orla";
const destination = path.resolve("release", name);
// Cargo can miss an input restored with an older timestamp. Rust embeds these
// exact JSON bytes in the launcher with include_str!, including line endings.
const embeddedConfig = ["flags", "preferences", "local-state"];
if (win) embeddedConfig.push("windows-network", "windows-profiles");
function verifyLauncher(file) {
  const image = fs.readFileSync(file);
  for (const item of embeddedConfig) {
    const src = "core/" + item + ".json";
    const config = fs.readFileSync(src);
    if (!config.length || !image.includes(config))
      throw Error("Rebuild the Orla launcher before packaging. Stale " + src);
  }
}
verifyLauncher("target/release/Orla" + exe);
if (win) {
  verifyPanel("target/panel-win", version, commit);
  const profiles = fs.readFileSync("core/windows-profiles.json");
  if (!fs.readFileSync("target/panel-win/Orla.Painel.dll").includes(profiles))
    throw Error("Recompile o painel com os mesmos perfis do iniciador.");
  if (
    distribution &&
    fs.existsSync("target/panel-win/org.orla.painel.espacos090.json")
  )
    throw Error(
      "A distribuição estável precisa de uma compilação sem --spaces-preview.",
    );
}
fs.mkdirSync("release", { recursive: true });
const dir = fs.mkdtempSync(path.resolve("release", ".pack-"));
const tmp = path.resolve(".cache");
const copy = (src, dest) =>
  fs.cpSync(src, dest, {
    recursive: true,
    verbatimSymlinks: true,
    force: true,
    filter: (s) => !s.endsWith("_metadata"),
  });
fs.mkdirSync(tmp, { recursive: true });

async function digest(file) {
  const hash = createHash("sha256");
  for await (const data of createReadStream(file)) hash.update(data);
  return hash.digest("hex");
}
function run(name, args) {
  execFileSync(name, args, { stdio: "inherit" });
}
async function portable() {
  if ((!win && process.platform !== "linux") || process.arch !== "x64")
    throw Error(
      "Use --runtime with an extracted Chromium directory on this platform.",
    );
  const zip = path.join(tmp, win ? "chromium.zip" : "chromium.tar.xz");
  if (!fs.existsSync(zip))
    run(win ? "curl.exe" : "curl", [
      "-q",
      "-fL",
      "--proto",
      "=https",
      "--proto-redir",
      "=https",
      "--retry",
      "2",
      "-o",
      zip,
      config.browser_download_url,
    ]);
  if ("sha256:" + (await digest(zip)) !== config.digest)
    throw Error("Chromium SHA-256 mismatch");
  // Never trust a previously extracted cache. Only extract the verified archive.
  const staging = fs.mkdtempSync(path.join(tmp, "portable-"));
  run("tar", [win ? "-xf" : "-xJf", zip, "-C", staging]);
  return path.join(staging, config.name.replace(/\.(zip|tar\.xz)$/, ""));
}
const systemExe = "/usr/lib/chromium/chromium";
const engine = system
  ? path.dirname(systemExe)
  : path.resolve(source || option("--runtime") || (await portable()));
if (mac && fs.existsSync(path.join(engine, "Orla.app/Contents/MacOS/Orla")))
  runtime = "Orla.app/Contents/MacOS/Orla";
if (!fs.existsSync(system ? systemExe : path.join(engine, runtime)))
  throw Error("Runtime missing " + runtime);
if (
  !fs.existsSync("dist/manifest.json") ||
  !fs.existsSync("dist/ublock/manifest.json")
)
  throw Error("Run npm run build before packaging.");
run(process.platform === "win32" ? "python" : "python3", [
  "scripts/prepare-ublock.py",
  "dist/ublock",
  "--check",
]);
if (system) {
  fs.mkdirSync(dir + "/runtime");
  fs.symlinkSync(systemExe, dir + "/runtime/chrome");
} else if (!source && !option("--runtime")) {
  fs.renameSync(engine, dir + "/runtime");
  fs.rmdirSync(path.dirname(engine));
} else if (!source) copy(engine, dir + "/runtime");
else {
  fs.mkdirSync(dir + "/runtime", { recursive: true });
  // Do not copy the entire object directory or the build cache.
  for (const name of fs.readdirSync(engine))
    if (
      /^(chrome|chrome_sandbox|chrome_crashpad_handler|icudtl.dat|locales|resources|MEIPreload|PrivacySandboxAttestationsPreloaded|Chromium.app|Orla.app|vk_swiftshader_icd.json)$|\.(pak|bin|so(\.\d+)*|dll|exe|manifest)$/i.test(
        name,
      )
    )
      copy(path.join(engine, name), dir + "/runtime/" + name);
}
if (win && !source && !option("--runtime"))
  run("python", ["scripts/windows-icon.py", dir]);
copy("dist", dir + "/extension");
if (win) copy("target/panel-win", dir + "/painel");
// The same offline guide runs from the source tree and the extracted package.
fs.writeFileSync(
  path.join(dir, "COMECE-AQUI.html"),
  fs
    .readFileSync("docs/COMECE-AQUI.html", "utf8")
    .replaceAll("\r\n", "\n")
    .replaceAll("../assets/", "./extension/"),
);
for (const binary of ["Orla", "orla-update", "orla-muse"])
  copy("target/release/" + binary + exe, dir + "/" + binary + exe);
verifyLauncher(dir + "/Orla" + exe);
for (const name of ["README.md", "NOTICE.md"])
  if (fs.existsSync(name)) copy(name, dir + "/" + name);
if (fs.existsSync("docs/licenses")) copy("docs/licenses", dir + "/licenses");
for (const file of fs.readdirSync("docs").filter((x) => x.endsWith(".md"))) {
  copy("docs/" + file, dir + "/docs/" + file);
}
fs.mkdirSync(dir + "/licenses", { recursive: true });
for (const list of [
  "ads",
  "privacy",
  "threat",
  "portuguese",
  "community",
  "regional",
  "servers",
])
  copy(
    "shields/lists/" + list + ".txt.gz",
    dir + "/licenses/" + list + ".txt.gz",
  );
copy("shields/compiler.rs", dir + "/licenses/compiler.rs");
copy("shields/cosmetic.rs", dir + "/licenses/cosmetic.rs");
copy("extensions/model/en-pt.json", dir + "/licenses/en-pt.json");
// Keep the exact upstream sources, license and adapter together. None of the
// archives or build instructions are installed into the extension directory.
copy("extensions/ublock", dir + "/licenses/ublock/extensions/ublock");
for (const file of [
  "identity.json",
  "manifest.json",
  "prepare-private.html",
  "prepare-private.js",
])
  copy("extensions/" + file, dir + "/licenses/ublock/extensions/" + file);
fs.mkdirSync(dir + "/licenses/ublock/scripts", { recursive: true });
copy(
  "scripts/prepare-ublock.py",
  dir + "/licenses/ublock/scripts/prepare-ublock.py",
);
if (win)
  for (const profile of ["trabalho", "estudo"])
    fs.writeFileSync(
      path.join(dir, "Orla - " + profile + ".cmd"),
      '@echo off\r\nstart "" "%~dp0Orla.exe" ' + profile + "\r\n",
    );
if (!win) {
  fs.chmodSync(dir + "/Orla", 0o755);
  if (
    !system &&
    !fs.lstatSync(path.join(dir, "runtime", runtime)).isSymbolicLink()
  )
    fs.chmodSync(path.join(dir, "runtime", runtime), 0o755);
  for (const name of ["trabalho", "estudo"])
    fs.writeFileSync(
      dir + "/orla-" + name,
      '#!/bin/sh\nexec "$(dirname "$0")/Orla" ' + name + "\n",
      { mode: 0o755 },
    );
}
// A content inventory lets the Windows and Linux packagers verify identical
// local UI assets. Generated extension metadata is deliberately outside it.
function inventoryPaths(root, prefix = "") {
  const names = [];
  for (const item of fs.readdirSync(root, { withFileTypes: true })) {
    const name = prefix + item.name;
    if (item.isDirectory())
      names.push(...inventoryPaths(path.join(root, item.name), name + "/"));
    else if (item.isFile()) names.push(name);
    else throw new Error("Unexpected link or special file: " + name);
  }
  return names;
}
async function inventory(root) {
  const files = Object.create(null);
  for (const entry of inventoryPaths(root).sort())
    files[entry] = await digest(path.join(root, entry));
  return files;
}
const extensionFiles = await inventory(dir + "/extension");
// System Chromium uses a link and macOS frameworks contain internal symlinks.
// Unpacked Windows and Linux builds include a complete regular-file inventory.
const runtimeFiles = system || mac ? null : await inventory(dir + "/runtime");
if (runtimeFiles && !runtimeFiles[runtime])
  throw new Error("Missing runtime executable: " + runtime);
if (compare) {
  const record = JSON.parse(fs.readFileSync(compare, "utf8"));
  const expected = record.extensionFiles;
  if (!expected || typeof expected !== "object" || Array.isArray(expected))
    throw Error("Missing extensionFiles in " + compare);
  const changed = [
    ...new Set([...Object.keys(expected), ...Object.keys(extensionFiles)]),
  ].filter((name) => expected[name] !== extensionFiles[name]);
  if (changed.length)
    throw Error("Different extension files: " + changed.join(", "));
  console.log("Extension verified:", Object.keys(expected).length, "files.");
}
for (const entry of [
  "index.html",
  "panel.html",
  "rail.html",
  "surface.html",
  "inicio-orla.html",
  "inicio-orla.js",
  "inicio-orla.css",
  "sakura.png",
  "luar.png",
  "solar.png",
  "garoa.png",
  "chuva-noturna.png",
  "bruma.png",
  "lume.png",
  "menu-icons.json",
  "app.js",
  "content.js",
  "site-rail.js",
  "picker.js",
  "youtube-player.js",
  "rules/visual.json",
  "rules/portuguese.json",
  "rules/community.json",
  "rules/builtin.json",
  "player-source.js",
  "video-feed.js",
  "video-mux.js",
  "video-background.js",
  "video-background.html",
  "worker.js",
  JSON.parse(fs.readFileSync(dir + "/extension/manifest.json")).background
    .service_worker,
])
  if (!extensionFiles[entry]) throw new Error("Missing file: " + entry);
fs.writeFileSync(
  dir + "/BUILD.json",
  JSON.stringify(
    {
      // A fourth extension component refreshes the unpacked worker without
      // changing the three-component browser/installer release.
      version,
      sourceCommit: commit,
      engine: source
        ? "Chromium + Orla"
        : system
          ? systemExe
          : option("--runtime")
            ? "custom"
            : config.name,
      profile: "pessoal",
      exeHash: await digest(dir + "/Orla" + exe),
      manifestHash: extensionFiles["manifest.json"],
      extensionFiles,
      updaterHash: await digest(dir + "/orla-update" + exe),
      museHash: await digest(dir + "/orla-muse" + exe),
      engineHash:
        runtimeFiles?.[runtime] ??
        (await digest(path.join(dir, "runtime", runtime))),
      runtimeFiles,
      ...(win ? { panelFiles: await inventory(dir + "/painel") } : {}),
      revision: source
        ? JSON.parse(fs.readFileSync("core/revision.json")).commit
        : null,
      filters: JSON.parse(
        fs.readFileSync(dir + "/extension/rules/summary.json"),
      ),
    },
    null,
    2,
  ),
);
if (fs.existsSync(destination)) {
  const stamp = path.join(destination, "BUILD.json");
  if (
    fs.lstatSync(destination).isSymbolicLink() ||
    !fs.existsSync(stamp) ||
    !JSON.parse(fs.readFileSync(stamp)).manifestHash ||
    fs.existsSync(path.join(destination, "updates"))
  )
    throw Error("A pasta de destino já existe. Preserve-a antes de continuar.");
  // Preserve the old package on rebuild, including any user-curated files.
  const prior = path.join(tmp, name + "-previous-" + Date.now());
  fs.renameSync(destination, prior);
  try {
    fs.renameSync(dir, destination);
  } catch (e) {
    fs.renameSync(prior, destination);
    throw e;
  }
  console.log("Cópia anterior preservada em", prior);
} else fs.renameSync(dir, destination);
console.log("Pronto em", destination);
