// A long, local UI session. Block resolution and fulfill all app documents
// from memory. No account, external services, API key or user profile.
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { socialApps } from "../core/apps.ts";
import { engine, ext, flags, origin } from "./browser.mjs";
import { digest, websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";

const full = process.argv.includes("--hour");
const cycles = full ? 60 : 5;
const pause = full ? 60000 : 0;
const installed = websiteInventory();
const native =
  JSON.parse(fs.readFileSync(path.resolve(ext, "../BUILD.json"))).engine ===
  "Chromium + Orla";
const folder = full
  ? native
    ? "artifacts/linux-fork"
    : "artifacts"
  : ".cache";
const file = path.join(
  folder,
  full
    ? "sidebar-session.json"
    : native
      ? "sidebar-native-pilot.json"
      : "sidebar-pilot.json",
);
fs.mkdirSync(folder, { recursive: true });
if (full)
  assert(!fs.existsSync(file), "Preserve the last long-session result first");
const apps = socialApps.filter((a) => a.id !== "muse");
assert.deepEqual(
  apps.map((a) => a.id),
  ["whatsapp", "instagram", "discord", "x", "telegram"],
);
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-soak-"));
const report = {
  ...installed,
  platform: process.platform,
  started: new Date().toISOString(),
  sources: Object.fromEntries(
    ["tests/sidebar-session.mjs", "core/apps.ts"].map((f) => [f, digest(f)]),
  ),
  offline: true,
  cycles: 0,
  splits: 0,
  previews: 0,
  draftChecks: 0,
  crashes: 0,
  pageErrors: 0,
  outsideRequests: 0,
  loads: Object.fromEntries(apps.map((a) => [a.id, 0])),
  checkpoints: [],
  ok: false,
};
const tracked = new Map();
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
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "about:blank",
    ],
  });
  const watch = (p) => {
    p.on("crash", () => report.crashes++);
    p.on("pageerror", () => report.pageErrors++);
  };
  ctx.on("page", watch);
  const home = ctx.pages()[0];
  watch(home);
  await ctx.route(/^https?:\/\//, async (route) => {
    const req = route.request(),
      app = apps.find((a) => a.url === req.url());
    if (app && req.isNavigationRequest() && req.method() === "GET") {
      report.loads[app.id]++;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><link rel="icon" href="data:,"><title>Teste ${app.id}</title><input aria-label="Rascunho" autocomplete="off">`,
      });
    }
    report.outsideRequests++;
    await route.abort();
  });
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html", { timeout: 60000 });
  await until(home, async () => {
    const state = await chrome.storage.local.get(["policyError", "prefs"]);
    return (
      state.policyError === "" &&
      (state.prefs?.mode ?? "standard") === "standard"
    );
  });
  const homeId = await home.evaluate(
    async () => (await chrome.tabs.getCurrent()).id,
  );
  assert(Number.isInteger(homeId));
  const button = (name) =>
    home.getByRole("button", { name, exact: true }).first();
  const icon = (id) => home.locator(`button[data-app="${id}"]`);
  const session = performance.now();
  for (let n = 0; n < cycles; n++) {
    for (const index of [n % apps.length, (n + 2) % apps.length]) {
      const app = apps[index],
        first = !tracked.has(app.id);
      const created = first
        ? ctx.waitForEvent("page", { timeout: 60000 })
        : Promise.resolve(tracked.get(app.id).page);
      const [page] = await Promise.all([created, icon(app.id).click()]);
      await page.waitForURL(app.url, { waitUntil: "domcontentloaded" });
      const tabId = await until(
        home,
        async ({ homeId, url }) => {
          const tabs = (
            await chrome.tabs.query({ currentWindow: true })
          ).filter((t) => t.splitViewId >= 0);
          return (
            tabs.length === 2 &&
            tabs[0].splitViewId === tabs[1].splitViewId &&
            tabs[0].url === url &&
            tabs[1].id === homeId &&
            tabs[0].index < tabs[1].index &&
            tabs[0].id
          );
        },
        { homeId, url: app.url },
      );
      await home
        .locator(
          `button[data-app="${app.id}"][aria-pressed="true"][aria-busy="false"]`,
        )
        .waitFor();
      assert.equal(await page.title(), "Teste " + app.id);
      const field = page.getByLabel("Rascunho");
      if (first) {
        tracked.set(app.id, { page, tabId });
        await field.fill("ensaio-" + app.id);
      }
      assert.equal(tabId, tracked.get(app.id).tabId);
      assert.equal(await field.inputValue(), "ensaio-" + app.id);
      report.splits++;
    }
    await button("Encerrar divisão do app").click();
    await until(
      home,
      async ({ homeId, ids }) => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        return (
          tabs.length === ids.length + 1 &&
          tabs.every((t) => !(t.splitViewId >= 0) && !t.discarded) &&
          tabs.some((t) => t.id === homeId && t.active) &&
          ids.every((id) => tabs.some((t) => t.id === id))
        );
      },
      { homeId, ids: Array.from(tracked.values(), (v) => v.tabId) },
    );
    for (const [id, { page }] of tracked) {
      assert.equal(
        await page.getByLabel("Rascunho").inputValue(),
        "ensaio-" + id,
      );
      report.draftChecks++;
    }
    await icon("muse").click();
    const prompt = "Ensaio local do ciclo " + (n + 1);
    await home.getByLabel("Pergunte ao Muse").fill(prompt);
    await button("Revisar pergunta").click();
    const value = await home.locator(".muse-draft").inputValue();
    assert(value.includes(prompt) && !value.includes("ensaio-"));
    await button("Voltar").click();
    await button("Fechar o Muse").click();
    await home.locator(".muse-panel").waitFor({ state: "hidden" });
    report.previews++;
    report.cycles++;
    assert.equal(ctx.pages().length, tracked.size + 1);
    assert.equal(
      report.pageErrors + report.outsideRequests + report.crashes,
      0,
    );
    if (n === 0 || (n + 1) % 5 === 0) {
      report.checkpoints.push({
        cycle: n + 1,
        tabs: ctx.pages().length,
        elapsedSeconds: Math.floor((performance.now() - session) / 1000),
      });
      console.log(
        "Cycle",
        n + 1,
        "splits",
        report.splits,
        "draft checks",
        report.draftChecks,
      );
    }
    await delay(Math.max(0, session + (n + 1) * pause - performance.now()));
  }
  const final = await home.evaluate(async () =>
    (await chrome.tabs.query({ currentWindow: true })).map((t) => ({
      id: t.id,
      discarded: t.discarded,
      split: t.splitViewId >= 0,
      active: t.active,
    })),
  );
  assert.equal(final.length, 6);
  assert(final.every((t) => !t.discarded && !t.split));
  assert(final.some((t) => t.id === homeId && t.active));
  assert.equal(tracked.size, 5);
  for (const [id, { page, tabId }] of tracked) {
    assert(final.some((t) => t.id === tabId));
    assert.equal(
      await page.getByLabel("Rascunho").inputValue(),
      "ensaio-" + id,
    );
    report.draftChecks++;
  }
  report.elapsedSeconds = Math.floor((performance.now() - session) / 1000);
  report.finalTabs = final.length;
  assert(Object.values(report.loads).every((n) => n === 1));
  assert.equal(report.pageErrors + report.outsideRequests + report.crashes, 0);
  await ctx.close();
  ctx = undefined;
  assert.deepEqual(websiteInventory(), installed);
  report.ok = true;
  console.log(
    "OK",
    report.cycles,
    "cycles",
    report.splits,
    "splits",
    report.draftChecks,
    "draft checks",
    report.elapsedSeconds,
    "s",
  );
} finally {
  await ctx?.close();
  report.finished = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(report, null, 2) + "\n", {
    flag: full ? "wx" : "w",
  });
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 6,
    retryDelay: 300,
  });
}
