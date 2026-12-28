// Two real windows, two temporary user-data directories and one offline fixture.
// A shortcut is shared within a profile. Its tabs and split controls belong to a window.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { browser, ext, origin } from "./browser.mjs";
import { digest, websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";

const installed = websiteInventory();
const native =
  JSON.parse(fs.readFileSync(path.resolve(ext, "../BUILD.json"))).engine ===
  "Chromium + Orla";
const out = path.join(
  native ? "artifacts/linux-fork" : "artifacts",
  "app-windows.json",
);
const base = fs.mkdtempSync(path.join(tmpdir(), "orla-app-windows-"));
const start = origin + "index.html";
const appUrl = "https://inbox.orla.test/";
const label = "Correio local";
const report = {
  ...installed,
  platform: process.platform,
  started: new Date().toISOString(),
  sourceSHA256: digest("tests/app-windows.mjs"),
  appsSHA256: digest("core/apps.ts"),
  offline: true,
  launches: 0,
  loads: 0,
  unexpected: 0,
  crashes: 0,
  pageErrors: 0,
  ok: false,
};
const button = (page, name) =>
  page.getByRole("button", { name, exact: true }).first();
const compose = (page) => page.getByLabel("Rascunho");
const ready = async (home) => {
  await home.waitForURL(start);
  await button(home, "Adicionar aplicativo").waitFor({ state: "visible" });
  await until(
    home,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
};
async function visit(directory, exercise) {
  const profile = path.join(base, directory);
  if (!fs.existsSync(profile)) {
    fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
    fs.copyFileSync(
      "core/preferences.json",
      path.join(profile, "Default/Preferences"),
    );
    fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  }
  const { ctx, page } = await browser({
    root: profile,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--window-size=1536,960"],
  });
  try {
    report.launches++;
    const observe = (p) => {
      p.on("crash", () => report.crashes++);
      p.on("pageerror", () => report.pageErrors++);
    };
    ctx.pages().forEach(observe);
    ctx.on("page", observe);
    await ctx.route(/^https?:\/\//, (route) => {
      const req = route.request();
      if (
        req.url() !== appUrl ||
        req.method() !== "GET" ||
        !req.isNavigationRequest()
      ) {
        report.unexpected++;
        return route.abort();
      }
      report.loads++;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: '<!doctype html><title>Correio</title><link rel="icon" href="data:,"><main><textarea aria-label="Rascunho"></textarea></main>',
      });
    });
    await ready(page);
    await exercise(page, ctx);
  } finally {
    await ctx.close();
  }
}
const pair = (page, active = true) =>
  until(
    page,
    async ({ active, url }) => {
      const win = await chrome.windows.getCurrent();
      const tabs = await chrome.tabs.query({ windowId: win.id });
      if (tabs.length !== 2) return false;
      const app = tabs.find((t) => t.url?.startsWith(url));
      // The tabs API may expose chrome://newtab/ for the extension document.
      const current = await chrome.tabs.getCurrent();
      const home = tabs.find((t) => t.id === current?.id);
      if (!app || !home || app.id === home.id) return false;
      const key = "appPane:" + win.id;
      const info = (await chrome.storage.session.get(key))[key];
      if (
        active
          ? app.index !== 0 ||
            !(app.splitViewId >= 0) ||
            app.splitViewId !== home.splitViewId ||
            info?.mainTabId !== home.id ||
            info?.appTabId !== app.id ||
            info?.splitViewId !== app.splitViewId
          : info || !home.active || tabs.some((t) => t.splitViewId >= 0)
      )
        return false;
      return { windowId: win.id, mainTabId: home.id, appTabId: app.id };
    },
    { active, url: appUrl },
  );
async function createApp(home, ctx) {
  await home.bringToFront();
  const [app] = await Promise.all([
    // The tab can exist before the first URL is committed.
    ctx.waitForEvent("page"),
    button(home, label).click(),
  ]);
  await app.waitForURL(appUrl);
  await compose(app).waitFor({ state: "visible" });
  const ids = await pair(home);
  return { home, app, ids };
}
const pinned = (page) =>
  until(
    page,
    async ({ name, url }) => {
      const apps = (await chrome.storage.local.get("apps")).apps;
      const entry = apps?.at(-2);
      return entry?.name === name &&
        entry.url === url &&
        [...document.querySelectorAll(".social-button")].at(-2)?.dataset.app ===
          entry.id
        ? entry.id
        : false;
    },
    { name: label, url: appUrl },
  );
const noPane = (page) =>
  page.evaluate(
    async () =>
      !Object.keys(await chrome.storage.session.get(null)).some((k) =>
        /^(appPane|appStarts):/.test(k),
      ),
  );
const closePair = async ({ home, ids }) => {
  await home.bringToFront();
  await button(home, "Encerrar divisão do app").click();
  assert.deepEqual(await pair(home, false), ids);
};
let saved;
try {
  await visit("first", async (a, ctx) => {
    const [b] = await Promise.all([
      ctx.waitForEvent("page"),
      a.evaluate(async (url) => {
        await chrome.windows.create({
          url,
          type: "normal",
          width: 1350,
          height: 860,
        });
      }, start),
    ]);
    await ready(b);
    await a.bringToFront();
    await button(a, "Adicionar aplicativo").click();
    await a.getByLabel("Nome do app", { exact: true }).fill(label);
    await a.getByLabel("Endereço HTTPS", { exact: true }).fill(appUrl);
    await button(a, "Adicionar à barra").click();
    await a.getByTitle("Subir " + label).click();
    await button(a, "Fechar").click();
    saved = await pinned(a);
    assert.equal(await pinned(b), saved);
    report.sharedOrder = true;
    console.log("OK shortcut and order in two windows");
    const left = await createApp(a, ctx);
    await compose(left.app).fill("A");
    await left.app.evaluate(() => {
      localStorage.setItem("test-origin", "A");
      history.replaceState(null, "", "/inbox/one");
    });
    const right = await createApp(b, ctx);
    assert.notEqual(left.ids.windowId, right.ids.windowId);
    assert.equal(
      new Set([
        left.ids.mainTabId,
        left.ids.appTabId,
        right.ids.mainTabId,
        right.ids.appTabId,
      ]).size,
      4,
    );
    assert.equal(
      await right.app.evaluate(() => localStorage.getItem("test-origin")),
      "A",
    );
    await compose(right.app).fill("B");
    await right.app.evaluate(() =>
      history.replaceState(null, "", "/inbox/two"),
    );
    await closePair(left);
    assert.deepEqual(await pair(b), right.ids);
    await button(a, label).click();
    assert.deepEqual(await pair(a), left.ids);
    await closePair(right);
    assert.deepEqual(await pair(a), left.ids);
    await button(b, label).click();
    assert.deepEqual(await pair(b), right.ids);
    assert.equal(await compose(left.app).inputValue(), "A");
    assert.equal(await compose(right.app).inputValue(), "B");
    assert.equal(report.loads, 2);
    report.independentSplits = true;
    report.unchangedDrafts = 2;
    console.log("OK two drafts, independent controls and same tabs");
    // Close the fixture pages before exiting to start without restored tabs.
    await closePair(right);
    await right.app.close();
    await b.close();
    await closePair(left);
    await left.app.close();
  });
  await visit("second", async (page, ctx) => {
    assert(await noPane(page));
    assert.equal(await button(page, label).count(), 0);
    assert(
      !(await page.evaluate(
        async (id) =>
          (await chrome.storage.local.get("apps")).apps?.some(
            (a) => a.id === id,
          ) ?? false,
        saved,
      )),
    );
    const probe = await ctx.newPage();
    await probe.goto(appUrl);
    assert.equal(
      await probe.evaluate(() => localStorage.getItem("test-origin")),
      null,
    );
    await probe.evaluate(() => localStorage.setItem("test-origin", "B"));
    await probe.close();
    report.separateProfile = true;
    console.log("OK second profile has neither the shortcut nor the marker");
  });
  await visit("first", async (home, ctx) => {
    assert.equal(await pinned(home), saved);
    assert(await noPane(home));
    const reopened = await createApp(home, ctx);
    assert.equal(
      await reopened.app.evaluate(() => localStorage.getItem("test-origin")),
      "A",
    );
    assert.equal(await compose(reopened.app).inputValue(), "");
    await closePair(reopened);
    report.restoredOrder = true;
    report.sessionReset = true;
    console.log("OK original shortcut, order and site storage after restart");
  });
  assert.deepEqual(websiteInventory(), installed);
  assert.deepEqual(
    [
      report.launches,
      report.loads,
      report.unexpected,
      report.crashes,
      report.pageErrors,
    ],
    [3, 4, 0, 0, 0],
  );
  report.ok = true;
} finally {
  fs.rmSync(base, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 300,
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  report.finished = new Date().toISOString();
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + "\n");
}
