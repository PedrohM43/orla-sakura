// Explicit public visit only. No account, QR inspection, screenshot or input on WhatsApp.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { socialApps } from "../core/apps.ts";
import { engine, flags, origin } from "./browser.mjs";
import { digest, websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";

const live = process.argv.includes("--online");
const target = "https://web.whatsapp.com/";
assert.equal(socialApps.find((x) => x.id === "whatsapp").url, target);
const installed = websiteInventory();
const started = new Date().toISOString();
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-test-split-"));
const report = {
  ...installed,
  platform: process.platform,
  started,
  sourceSHA256: digest("tests/whatsapp-split.mjs"),
  appsSHA256: digest("core/apps.ts"),
  online: live,
  http: null,
  split: false,
  appFirst: false,
  login: false,
  appSurvived: false,
  homeSurvived: false,
  ok: false,
};
let ctx;
try {
  fs.mkdirSync(path.join(profile, "Default"));
  fs.copyFileSync(
    "core/preferences.json",
    path.join(profile, "Default/Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  ctx = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    chromiumSandbox: true,
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    viewport: null,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "--window-size=1536,960",
      ...(live ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND"]),
      "about:blank",
    ],
  });
  if (!live)
    await ctx.route(/^https?:\/\//, (route) =>
      route.request().url() === target
        ? route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><title>Orla test</title><main>Link a device to see your conversations</main>",
          })
        : route.abort(),
    );
  const page = ctx.pages()[0];
  await page.goto("chrome://newtab/");
  await page.waitForURL(origin + "index.html", { timeout: 60000 });
  await until(page, async () => {
    const state = await chrome.storage.local.get(["policyError", "prefs"]);
    const enabled = await chrome.declarativeNetRequest.getEnabledRulesets();
    return (
      state.policyError === "" &&
      (state.prefs?.mode ?? "standard") === "standard" &&
      ["ads", "base", "privacy", "threat"].every((id) => enabled.includes(id))
    );
  });
  // The tabs API may expose chrome://newtab/ while the real document has
  // an extension URL. Compare each surface to its own pre-split value.
  const { homeId, homeUrl } = await page.evaluate(async () => {
    const tab = await chrome.tabs.getCurrent();
    return { homeId: tab.id, homeUrl: tab.url };
  });
  assert(Number.isInteger(homeId) && homeUrl);
  const control = page.locator('[data-app="whatsapp"]');
  await control.waitFor({ state: "visible" });
  assert.equal(await control.count(), 1);
  // An extension-created tab can receive its first response before the driver
  // attaches. Read status from the loaded document after verifying the split.
  const [app] = await Promise.all([
    ctx.waitForEvent("page", { timeout: 60000 }),
    control.click(),
  ]);
  await app.waitForURL((url) => url.origin === new URL(target).origin, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  const appId = await until(
    page,
    async ({ homeId, target }) => {
      const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(
        (t) => t.splitViewId >= 0,
      );
      if (
        tabs.length !== 2 ||
        tabs[0].splitViewId !== tabs[1].splitViewId ||
        tabs[1].id !== homeId
      )
        return false;
      if (!tabs[0].url?.startsWith(target) || tabs[0].index >= tabs[1].index)
        return false;
      return tabs[0].id;
    },
    { homeId, target },
    { timeout: 60000 },
  );
  report.split = true;
  report.appFirst = true;
  console.log("OK app first in split, original tab second");
  const apps = ctx
    .pages()
    .filter((p) => p !== page && p.url().startsWith(target));
  assert.equal(apps.length, 1);
  assert.equal(apps[0], app);
  report.http = await app.evaluate(
    () => performance.getEntriesByType("navigation")[0]?.responseStatus ?? null,
  );
  console.log("Navigation status", report.http);
  assert.equal(report.http, 200);
  report.login = await until(
    app,
    () => {
      // Only the result of the local predicate leaves the renderer.
      const text = document.body?.innerText || "";
      return (
        location.origin === "https://web.whatsapp.com" &&
        performance.getEntriesByName("first-contentful-paint").length > 0 &&
        /link a device|link your account|log in|sign in|entrar|conectar aparelho|conectar sua conta|qr code|c[oó]digo qr|iniciar sess[aã]o/i.test(
          text,
        ) &&
        !/unsupported browser|update your browser|browser (is )?not supported|atualize (o |seu )?navegador|navegador incompat[ií]vel|verify (that )?you are human/i.test(
          text,
        )
      );
    },
    null,
    { timeout: 60000, polling: 500 },
  );
  assert.equal(new URL(app.url()).origin, new URL(target).origin);
  await page
    .getByRole("button", { name: "Encerrar divisão do app", exact: true })
    .first()
    .click();
  await until(
    page,
    async ({ appId, homeId, homeUrl, target }) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      return (
        !tabs.some((t) => t.splitViewId >= 0) &&
        tabs.some((t) => t.id === appId && t.url?.startsWith(target)) &&
        tabs.some((t) => t.id === homeId && t.active && t.url === homeUrl)
      );
    },
    { appId, homeId, homeUrl, target },
  );
  report.appSurvived = !app.isClosed();
  report.homeSurvived =
    !page.isClosed() && page.url() === origin + "index.html";
  report.ok = report.appSurvived && report.homeSurvived;
  assert(report.ok);
} finally {
  await ctx?.close().catch(() => {});
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 400,
  });
  assert.deepEqual(websiteInventory(), installed);
  report.finished = new Date().toISOString();
  const outputDir = live ? "artifacts" : ".cache";
  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(
    path.join(outputDir, "whatsapp-split.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(
    live ? "Public" : "Local",
    report.http,
    "split",
    report.split,
    "login",
    report.login,
    "preserved",
    report.ok,
  );
}
