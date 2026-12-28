// No outside route or account. Exercise first use and the Settings retry action separately.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { engine, flags } from "./browser.mjs";

const root = process.env.HOME;
assert.equal(process.platform, "linux");
assert(path.basename(root).startsWith("orla-hunspell-"));
assert.notEqual(process.getuid(), 0);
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
for (const mode of ["automatic", "retry"]) {
  const profile = path.join(root, mode);
  const prefs = JSON.parse(fs.readFileSync("core/preferences.json"));
  prefs.browser = { ...prefs.browser, enable_spellchecking: true };
  prefs.spellcheck = {
    ...prefs.spellcheck,
    dictionaries: ["en-US"],
    use_spelling_service: false,
  };
  prefs.intl = { ...prefs.intl, accept_languages: "en-US,en" };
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
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "--no-proxy-server",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "--log-net-log=" + path.join(root, mode + ".json"),
      "about:blank",
    ],
  });
  try {
    const page = ctx.pages()[0];
    await page.setContent('<textarea spellcheck="true"></textarea>');
    await page.locator("textarea").fill("Orla local example ");
    await page.goto("chrome://settings/languages", { timeout: 60000 });
    const status = async () =>
      (
        await chrome.languageSettingsPrivate.getSpellcheckDictionaryStatuses()
      ).find((x) => x.languageCode === "en-US");
    await page.waitForFunction(
      async () =>
        (
          await chrome.languageSettingsPrivate.getSpellcheckDictionaryStatuses()
        ).some(
          (x) => x.languageCode === "en-US" && x.downloadFailed && !x.isReady,
        ),
      null,
      { timeout: 30000 },
    );
    assert((await page.evaluate(status)).downloadFailed);
    if (mode === "retry") {
      await page.evaluate(() =>
        chrome.languageSettingsPrivate.retryDownloadDictionary("en-US"),
      );
    }
    await delay(6000);
    const last = await page.evaluate(status);
    assert(last.downloadFailed && !last.isReady);
    console.log("OK missing dictionary", mode);
  } finally {
    await ctx.close();
  }
}
