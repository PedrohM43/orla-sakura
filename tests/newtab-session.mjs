import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { engine, flags } from "./browser.mjs";

const root = process.env.HOME;
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0);
assert(path.basename(root).startsWith("orla-native-tab-"));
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
const options = flags.filter((f) => !f.startsWith("--load-extension="));
assert.equal(options.length, flags.length - 1);
assert(options.includes("--disable-background-networking"));
const profile = path.join(root, "profile");
fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
fs.copyFileSync(
  "core/preferences.json",
  path.join(profile, "Default/Preferences"),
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
    "--headless",
    "--user-data-dir=" + profile,
    "--remote-debugging-pipe",
    "--host-resolver-rules=MAP * ~NOTFOUND",
    "--log-net-log=" + path.join(root, "trace.json"),
    "about:blank",
  ],
});
try {
  const page = ctx.pages()[0];
  await page.goto("chrome://new-tab-page/", { timeout: 60000 });
  assert.equal(page.url(), "chrome://new-tab-page/");
  await page.locator("ntp-app #oneGoogleBar").waitFor({
    state: "attached",
    timeout: 45000,
  });
  await delay(20000);
  assert.equal(page.url(), "chrome://new-tab-page/");
  assert(!page.isClosed());
  console.log(
    "OK Chromium built-in page with its Google bar element, no Orla extension",
  );
} finally {
  await ctx.close();
}
