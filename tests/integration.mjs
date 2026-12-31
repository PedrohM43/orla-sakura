// Run only deterministic local checks. External site and idle network audits
// require separate, explicit commands and never form part of this suite.
import { spawnSync } from "node:child_process";
import { digest, packageInventory } from "./inventory.mjs";
import fs from "node:fs";
import { engine, ext } from "./browser.mjs";
import path from "node:path";
import assert from "node:assert/strict";

const cases = [
  "smoke",
  "dock",
  "apps",
  "panes",
  "site-insets",
  "focus",
  "scenes",
  "scenes-recovery",
  "scenes-responsive",
  "rail-editor",
  "player",
  "player-tab",
  "music",
  "video-download",
  "video-parts",
  "workspace",
  "spaces",
  "unified-spaces",
  "smart-spaces",
  "space-switching",
  "space-tabs",
  "muse",
  "customize",
  "features",
  "shield",
  "youtube-ads",
  "exceptions",
  "permissions",
  "instagram-login",
  "processes",
  "control",
  "transfer",
  "restart",
  "bounce",
  "fingerprint",
  "protection",
  "isolation",
  "translation",
  "compat",
];
const installed = packageInventory();
const report = {
  platform: process.platform,
  started: new Date().toISOString(),
  engine: engine.split(/[\\/]/).slice(-3).join("/"),
  installed,
  inventorySHA256: digest("tests/inventory.mjs"),
  harnessSHA256: digest("tests/integration.mjs"),
  browserSHA256: digest("tests/browser.mjs"),
  sampleSHA256: digest("tests/public-sample.mjs"),
  panelFixtureSHA256: digest("tests/integrated-fixture.mjs"),
  railControlsSHA256: digest("tests/pane-controls.mjs"),
  movieFixtureSHA256: digest("tests/movie-fixture.mjs"),
  articleSHA256: digest("tests/article.mjs"),
  manifestSHA256: digest(path.join(ext, "manifest.json")),
  appSHA256: digest(path.join(ext, "app.js")),
  workerSHA256: digest(path.join(ext, "worker.js")),
  museSHA256: digest(
    path.join(
      path.basename(ext) === "extension" ? path.dirname(ext) : "target/release",
      process.platform === "win32" ? "orla-muse.exe" : "orla-muse",
    ),
  ),
  checks: [],
};
fs.mkdirSync("artifacts", { recursive: true });
for (const name of cases) {
  const start = performance.now();
  console.log(">>>", name);
  const args = ["tests/" + name + ".mjs"];
  if (name === "apps") args.push("--report");
  const result = spawnSync(process.execPath, args, {
    stdio: "inherit",
    windowsHide: true,
  });
  const passed = !result.error && result.status === 0;
  if (result.error) console.error(result.error.message);
  report.checks.push({
    name,
    passed,
    ms: Math.round(performance.now() - start),
    sourceSHA256: digest(args[0]),
  });
  if (!passed) process.exitCode = 1;
}
report.finished = new Date().toISOString();
assert.deepEqual(
  packageInventory(),
  installed,
  "Package changed during the suite",
);
report.ok = report.checks.every((x) => x.passed);
console.table(
  report.checks.map(({ name, passed, ms }) => ({ name, passed, ms })),
);
fs.writeFileSync(
  "artifacts/integration.json",
  JSON.stringify(report, null, 2) + "\n",
);
