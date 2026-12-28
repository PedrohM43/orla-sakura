import { createHash } from "node:crypto";
import fs from "node:fs";
import { engine, ext } from "./browser.mjs";
import path from "node:path";
import assert from "node:assert/strict";

export function digest(file) {
  const fileId = fs.openSync(file, "r");
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  const hash = createHash("sha256");
  try {
    let bytes;
    while ((bytes = fs.readSync(fileId, buffer, 0, buffer.length, null)) > 0)
      hash.update(buffer.subarray(0, bytes));
    return hash.digest("hex");
  } finally {
    fs.closeSync(fileId);
  }
}
// A standalone dist test can use any explicitly configured browser. For a
// packaged test, bind the successful run to the exact runtime as well as UI.
export function packageInventory() {
  if (path.basename(ext) !== "extension") return null;
  const base = path.dirname(ext);
  const file = path.join(base, "BUILD.json");
  const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!pkg.runtimeFiles) return null;
  const dir = path.join(base, "runtime");
  const exe = process.platform === "win32" ? "chrome.exe" : "chrome";
  assert.equal(path.resolve(engine), path.join(dir, exe));
  const inventory = (root, metadata) => {
    const result = Object.create(null);
    const visit = (folder, prefix = "") => {
      for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
        if (!prefix && metadata && item.name === "_metadata") continue;
        const full = path.join(folder, item.name);
        if (item.isDirectory()) visit(full, prefix + item.name + "/");
        else {
          assert(
            item.isFile(),
            "Unexpected link or special file in the package",
          );
          result[prefix + item.name] = digest(full);
        }
      }
    };
    visit(root);
    return Object.fromEntries(
      Object.keys(result)
        .sort()
        .map((k) => [k, result[k]]),
    );
  };
  const runtime = inventory(dir, false);
  assert.deepEqual(
    runtime,
    pkg.runtimeFiles,
    "The browser runtime differs from BUILD.json",
  );
  assert.equal(runtime[exe], pkg.engineHash);
  assert.deepEqual(
    inventory(ext, true),
    pkg.extensionFiles,
    "Extension inventory changed",
  );
  return {
    receiptSHA256: digest(file),
    engineHash: runtime[exe],
    runtimeCount: Object.keys(runtime).length,
    extensionCount: Object.keys(pkg.extensionFiles).length,
  };
}

export function websiteInventory() {
  const installed = packageInventory();
  assert(
    installed,
    "Set ORLA_ENGINE and ORLA_EXTENSION to the same installed package.",
  );
  const inputs = [
    "core/flags.json",
    "core/preferences.json",
    "core/local-state.json",
    "tests/browser.mjs",
    "tests/until.mjs",
    "tests/inventory.mjs",
  ];
  return {
    ...installed,
    inputs: Object.fromEntries(inputs.map((name) => [name, digest(name)])),
  };
}
