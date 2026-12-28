// Optional public compatibility measurement. No user session, form submission,
// challenge handling, screenshots, retries or collection of page contents.
import assert from "node:assert/strict";
import { digest, websiteInventory } from "./inventory.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { engine, flags, origin } from "./browser.mjs";
import { online } from "./public-sample.mjs";
import { until } from "./until.mjs";

if (!process.argv.includes("--online")) {
  console.log(
    "Para avaliar a amostra pública use node tests/web-pair.mjs --online.",
  );
  process.exit(0);
}
assert.equal(new Set(online).size, 50);
assert(online.every((host) => /^[a-z0-9.-]+\.[a-z]+$/.test(host)));
const installed = websiteInventory();
const report = {
  started: new Date().toISOString(),
  platform: process.platform,
  ...installed,
  sampleSHA256: digest("tests/public-sample.mjs"),
  scriptSHA256: digest("tests/web-pair.mjs"),
  flagsSHA256: digest("core/flags.json"),
  mode: "Independent clean profiles, same engine and launcher settings, only Orla loads the local extension. Sequential visits, alternating order. No retries.",
  visits: [],
};
fs.mkdirSync("artifacts", { recursive: true });
const save = () =>
  fs.writeFileSync(
    "artifacts/web-pair.json",
    JSON.stringify(report, null, 2) + "\n",
  );
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "orla-public-"));
const contexts = {};
async function open(label) {
  const candidate = label === "orla";
  const root = path.join(temp, label);
  fs.mkdirSync(path.join(root, "Default"), { recursive: true });
  fs.copyFileSync(
    "core/preferences.json",
    path.join(root, "Default/Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(root, "Local State"));
  const args = flags.filter(
    (flag) => candidate || !flag.startsWith("--load-extension="),
  );
  const ctx = await chromium.launchPersistentContext(root, {
    executablePath: engine,
    chromiumSandbox: true,
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    viewport: { width: 1366, height: 820 },
    args: [
      ...args,
      "--user-data-dir=" + root,
      "--headless",
      "--remote-debugging-pipe",
      "--mute-audio",
      "--autoplay-policy=user-gesture-required",
      "about:blank",
    ],
  });
  contexts[label] = ctx;
  const page = ctx.pages()[0] || (await ctx.newPage());
  await page.goto("chrome://newtab/");
  if (candidate) {
    await page.waitForURL(origin + "index.html", { timeout: 50000 });
    await until(
      page,
      async () => {
        const { prefs, policyError } = await chrome.storage.local.get([
          "prefs",
          "policyError",
        ]);
        const active = await chrome.declarativeNetRequest.getEnabledRulesets();
        return (
          policyError === "" &&
          (prefs?.mode ?? "standard") === "standard" &&
          !prefs?.trusted?.length &&
          ["ads", "base", "privacy", "threat"].every((key) =>
            active.includes(key),
          ) &&
          !active.includes("strict") &&
          !active.includes("aggressive")
        );
      },
      null,
      { timeout: 50000 },
    );
  } else {
    assert(!page.url().startsWith(origin));
    assert(!ctx.serviceWorkers().some((w) => w.url().startsWith(origin)));
  }
  assert.equal(
    ctx.browser().version(),
    report.version ?? ctx.browser().version(),
  );
  report.version = ctx.browser().version();
}
async function visit(label, domain) {
  const ctx = contexts[label];
  const page = await ctx.newPage();
  const row = { status: null, result: "error", blockedRequests: 0 };
  page.on("popup", (p) => p.close().catch(() => {}));
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  page.on("download", (d) => d.cancel().catch(() => {}));
  page.on("requestfailed", (req) => {
    if (req.failure()?.errorText === "net::ERR_BLOCKED_BY_CLIENT")
      row.blockedRequests++;
  });
  page.on("response", (res) => {
    if (res.request().isNavigationRequest() && res.frame() === page.mainFrame())
      row.status = res.status();
  });
  try {
    await page.goto("https://" + domain + "/", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    if (row.status >= 400) {
      row.result = "http";
    } else {
      await page.bringToFront();
      await page.waitForTimeout(5500);
      const signals = await page.evaluate(() => {
        const text = document.body?.innerText?.trim() || "";
        const challenge =
          /just a moment|access denied|verify (that )?you are (a )?human|unusual traffic|verify you're human|attention required|captcha|are you a robot|security check|error \d{3}|temporarily unavailable|verifique se você é humano|acesso negado/i.test(
            document.title + " " + text.slice(0, 400),
          );
        const paint =
          performance.getEntriesByName("first-contentful-paint").length > 0;
        return { challenge, paint, content: text.length >= 30 };
      });
      Object.assign(row, signals);
      row.result =
        row.status < 200 || row.status >= 400
          ? "http"
          : signals.challenge
            ? "challenge"
            : signals.paint && signals.content
              ? "rendered"
              : "inconclusive";
    }
  } catch (error) {
    row.error =
      String(error.message).match(/net::ERR_[A-Z0-9_]+/)?.[0] ||
      (error.name === "TimeoutError" ? "TIMEOUT" : "NAVIGATION_INCOMPLETE");
    if (row.status >= 400) row.result = "http";
  } finally {
    await page.close({ runBeforeUnload: false }).catch(() => {});
  }
  return row;
}
try {
  await open("orla");
  await open("reference");
  for (const [i, domain] of online.entries()) {
    const order = i % 2 ? ["reference", "orla"] : ["orla", "reference"];
    const row = { domain, first: order[0] };
    for (const label of order) row[label] = await visit(label, domain);
    report.visits.push(row);
    save();
    console.log(
      report.visits.length,
      domain,
      row.orla.result,
      row.reference.result,
    );
  }
  const rendered = (row, key) => row[key].result === "rendered";
  const both = (a, b) =>
    report.visits.filter(
      (r) => rendered(r, "orla") === a && rendered(r, "reference") === b,
    ).length;
  report.summary = {
    both: both(true, true),
    orlaOnly: both(true, false),
    referenceOnly: both(false, true),
    neither: both(false, false),
  };
  assert.deepEqual(websiteInventory(), installed);
  assert.equal(report.visits.length, 50);
  report.finished = new Date().toISOString();
  report.complete = true;
  save();
  console.log("OK", report.summary);
} finally {
  await Promise.all(
    Object.values(contexts).map((ctx) => ctx.close().catch(() => {})),
  );
  fs.rmSync(temp, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 400,
  });
}
