// Only run via speech-local.py. A fresh network namespace has no external route.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { engine, flags, origin } from "./browser.mjs";

const root = process.env.ORLA_SPEECH_ROOT;
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0);
assert(root && path.basename(root).startsWith("orla-speech-"));
assert.equal(process.env.HOME, root);
assert(process.env.ORLA_OUTER_net);
assert.notEqual(
  fs.readlinkSync("/proc/self/ns/net"),
  process.env.ORLA_OUTER_net,
);
assert.match(fs.readFileSync("/proc/self/status", "utf8"), /^CapEff:\s+0+$/m);
assert.deepEqual(Object.keys(os.networkInterfaces()).sort(), [
  "lo",
  "orlatest",
]);
assert(flags.includes("--disable-background-networking"));
const options = flags.map((arg) =>
  arg.startsWith("--enable-features=") ? arg + ",PreemptiveSodaDownload" : arg,
);
assert(options.some((arg) => arg.endsWith(",PreemptiveSodaDownload")));
for (const label of ["unused", "enabled"]) {
  const profile = path.join(root, label);
  const prefs = JSON.parse(fs.readFileSync("core/preferences.json"));
  prefs.accessibility ??= {};
  prefs.accessibility.captions ??= {};
  prefs.accessibility.captions.live_caption_enabled = label === "enabled";
  fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
  fs.writeFileSync(
    path.join(profile, "Default/Preferences"),
    JSON.stringify(prefs),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    chromiumSandbox: true,
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    args: [
      ...options,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--log-net-log=" + path.join(root, label + ".json"),
      "about:blank",
    ],
  });
  try {
    const page = ctx.pages()[0];
    await page.goto("chrome://newtab/", { timeout: 60000 });
    await page.waitForURL(origin + "index.html", { timeout: 60000 });
    await delay(15000);
  } finally {
    await ctx.close();
  }
}
