// This session must never run outside the isolated test network.
import { chromium } from "playwright-core";
import { engine, flags, origin } from "./browser.mjs";
import { until } from "./until.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
assert.equal(process.platform, "linux");
const tmp = process.env.ORLA_HTTPS_ROOT;
assert(tmp && path.basename(tmp).startsWith("orla-https-"));
assert.equal(process.env.HOME, tmp);
assert.notEqual(process.getuid(), 0);
assert.notEqual(
  fs.readlinkSync("/proc/self/ns/net"),
  process.env.ORLA_OUTER_net,
);
assert.match(fs.readFileSync("/proc/self/status", "utf8"), /^CapEff:\s+0+$/m);
assert.deepEqual(Object.keys(os.networkInterfaces()).sort(), [
  "lo",
  "orlatest",
]);
assert(
  !flags.some((x) =>
    /ignore-certificate-errors|disable-web-security|allow-running-insecure-content/.test(
      x,
    ),
  ),
);
const profile = path.join(tmp, "profile");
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
  timeout: process.env.ORLA_TEST_SLOW === "1" ? 90000 : 30000,
  ignoreDefaultArgs: true,
  args: [
    ...flags,
    "--user-data-dir=" + profile,
    "--headless",
    "--remote-debugging-pipe",
    "--no-proxy-server",
    "--host-resolver-rules=MAP *.orla.test 192.0.2.80,MAP * ~NOTFOUND",
    "about:blank",
  ],
});
try {
  if (process.env.ORLA_TEST_SLOW === "1") ctx.setDefaultTimeout(90000);
  const home = ctx.pages()[0];
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html");
  await until(
    home,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const p = await ctx.newPage();
  const response = await p.goto("https://inicio.orla.test/start");
  const result = {
    trustedDocument:
      response.status() === 200 && (await p.evaluate(() => isSecureContext)),
    secureScript: await p.evaluate(() => window.clean === true),
    mixedBlocked: await p.evaluate(() => window.mixed === undefined),
    upgraded: false,
    unmatchedCertificateRejected: false,
  };
  // The server opted into six high-entropy hints in the trusted response.
  // Revisit the same origin for both navigation and subresource observations.
  const probe = await ctx.newPage();
  for (const label of ["standard", "strict", "aggressive", "restored"]) {
    const mode = label === "restored" ? "standard" : label;
    await home.evaluate(async (mode) => {
      const { prefs } = await chrome.storage.local.get("prefs");
      await chrome.storage.local.set({ prefs: { ...prefs, mode } });
    }, mode);
    await until(
      home,
      async (mode) => {
        const rules = await chrome.declarativeNetRequest.getEnabledRulesets();
        const state = await chrome.storage.local.get(["prefs", "policyError"]);
        return (
          state.prefs?.mode === mode &&
          state.policyError === "" &&
          rules.includes("strict") === (mode !== "standard") &&
          rules.includes("aggressive") === (mode === "aggressive")
        );
      },
      mode,
    );
    const target = "https://inicio.orla.test/hints/" + label + "/";
    const document = await probe.goto(target + "page");
    assert.equal(document.status(), 200);
    const status = await probe.evaluate(async () => {
      const reply = await fetch("./fetch", { cache: "no-store" });
      await reply.text();
      return reply.status;
    });
    assert.equal(status, 200);
  }
  await probe.close();
  await p.bringToFront();
  await p.locator("a").click();
  await p.waitForLoadState("load");
  result.upgraded =
    p.url() === "https://destino.orla.test/upgrade" &&
    (await p.title()) === "Destino";
  // Since Chromium 159 displays a native AskBeforeHttpDialog above a
  // blank error page, inspecting that document cannot observe the warning.
  // Count the browser's own SHOW decision (0) in this disposable process.
  const browserSession = await ctx.browser().newBrowserCDPSession();
  const decisions = async () => {
    const query = "interstitial.https_first_mode.decision";
    const { histograms } = await browserSession.send("Browser.getHistograms", {
      query,
    });
    const match = histograms.find((h) => h.name === query);
    return (match?.buckets || []).reduce((acc, b) => {
      acc[String(b.low)] = b.count;
      return acc;
    }, {});
  };
  const before = await decisions();
  const fallback = "http://sem-tls.orla.test/fallback";
  const cd = await ctx.newCDPSession(p);
  await cd.send("Network.enable");
  await cd.send("Page.enable");
  let blocked = false;
  let inErrorPage = false;
  cd.on("Page.frameNavigated", ({ frame }) => {
    if (!frame.parentId)
      inErrorPage =
        frame.url.startsWith("chrome-error://") &&
        frame.unreachableUrl === fallback;
  });
  cd.on("Network.loadingFailed", ({ errorText, type }) => {
    if (type === "Document" && errorText === "net::ERR_BLOCKED_BY_CLIENT")
      blocked = true;
  });
  // Follow the link, never authorize the insecure fallback.
  assert.equal(await p.locator("a").getAttribute("href"), fallback);
  await Promise.all([
    p.waitForEvent("framenavigated", {
      predicate: (frame) => frame === p.mainFrame(),
      timeout: 30000,
    }),
    p.locator("a").click({ noWaitAfter: true }),
  ]);
  await p.waitForLoadState("load");
  const after = await decisions();
  result.warningEvents = (after[0] || 0) - (before[0] || 0);
  result.proceedEvents = (after[1] || 0) - (before[1] || 0);
  result.fallbackBlocked = blocked && inErrorPage;
  result.warningBeforeFallback =
    result.fallbackBlocked &&
    result.warningEvents === 1 &&
    result.proceedEvents === 0;
  await cd.detach();
  await browserSession.detach();
  const wrong = await ctx.newPage();
  try {
    await wrong.goto("https://errado.orla.test/wrong", { timeout: 20000 });
  } catch (e) {
    result.unmatchedCertificateRejected =
      /net::ERR_CERT_COMMON_NAME_INVALID/.test(e.message);
  }
  fs.writeFileSync(path.join(tmp, "results.json"), JSON.stringify(result));
} finally {
  await ctx.close();
}
