/** Companion of windows-panel.py. Only use the fresh test instance it started. */
import { strict as assert } from "node:assert";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { origin, ext } from "./browser.mjs";
import { websiteInventory } from "./inventory.mjs";
import { story, list } from "./article.mjs";
import { until } from "./until.mjs";

assert.equal(process.platform, "win32");
const timer = setTimeout(() => process.exit(124), 135_000);
const channel = createInterface({ input: process.stdin });
const lines = channel[Symbol.asyncIterator]();
const address = (await lines.next()).value;
assert(
  /^ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-f0-9-]{36}$/.test(address),
);
const report = {
  ...websiteInventory(),
  platform: process.platform,
  started: new Date().toISOString(),
  unexpected: 0,
  crashes: 0,
  loads: 0,
};
const reader = "https://leitura.orla.test/";
const shelf = "https://estante.orla.test/";
const documents = new Map([
  [reader, story],
  [shelf, list],
]);
const side = origin + "panel.html";
const painted = new Set();
const test = await chromium.connectOverCDP(address, { timeout: 10000 });
try {
  const [ctx] = test.contexts();
  assert.equal(test.contexts().length, 1);
  assert.equal(ctx.pages().length, 1);
  const startup = ctx.pages()[0];
  const track = (page) => page.on("crash", () => report.crashes++);
  track(startup);
  ctx.on("page", track);
  await startup.waitForURL(origin + "index.html");
  // Use a new tab after the initial tab with the test runner diagnostics.
  const home = await ctx.newPage();
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html");
  await startup.close();
  await until(
    home,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  await ctx.route(/^https?:\/\//, (route) => {
    const req = route.request();
    if (
      req.method() === "GET" &&
      req.isNavigationRequest() &&
      documents.has(req.url())
    ) {
      report.loads++;
      return route.fulfill({
        body: documents.get(req.url()),
        contentType: "text/html; charset=utf-8",
      });
    }
    if (
      req.method() === "GET" &&
      [reader, shelf].some((url) => req.url() === url + "costa.png") &&
      req.resourceType() === "image"
    ) {
      painted.add(req.url());
      return route.fulfill({
        body: fs.readFileSync(path.join(ext, "coast.png")),
        contentType: "image/png",
      });
    }
    report.unexpected++;
    return route.abort();
  });
  const shot = async (name) => {
    await wait(1050);
    assert.equal(report.unexpected + report.crashes, 0);
    console.log(name);
    assert.equal((await lines.next()).value, "ok");
  };
  const button = (name) =>
    home.getByRole("button", { name, exact: true }).first();
  const press = (selector) =>
    until(
      home,
      ({ side, selector }) => {
        const view = chrome.extension
          .getViews()
          .find((v) => v.location.href === side);
        const b = view?.document.querySelector(selector);
        if (!b || b.disabled || !b.checkVisibility()) return false;
        b.click();
        return true;
      },
      { side, selector },
    );
  const app = await ctx.newPage();
  await app.goto(shelf);
  await app.getByRole("heading", { name: "Para ler" }).waitFor();
  const initialAppId = await home.evaluate(
    async (url) =>
      (await chrome.tabs.query({ currentWindow: true })).find(
        (t) => t.url === url,
      )?.id,
    shelf,
  );
  assert(Number.isInteger(initialAppId));
  const article = await ctx.newPage();
  await article.goto(reader);
  await article.evaluate(() => document.images[0].decode());
  const width = await article.evaluate(() => innerWidth);
  await home.bringToFront();
  await wait(750);
  console.log("ready");
  assert.equal((await lines.next()).value, "ok");
  await button("Adicionar aplicativo").click();
  await home
    .getByLabel("Usar site aberto")
    .selectOption({ label: "estante.orla.test" });
  await home.getByLabel("Nome do app", { exact: true }).fill("Minha estante");
  assert.equal(
    await home.getByLabel("Endereço HTTPS", { exact: true }).inputValue(),
    shelf,
  );
  await button("Manter barra ao navegar").waitFor();
  await shot("adicionar");
  await button("Adicionar à barra").click();
  await home.getByTitle("Retirar Minha estante").waitFor();
  await button("Manter barra ao navegar").click();
  await home.locator(".app-rail").waitFor({ state: "hidden" });
  await article.bringToFront();
  await until(
    home,
    async (url) => {
      const contexts = await chrome.runtime.getContexts({
        contextTypes: ["SIDE_PANEL"],
        documentUrls: [url],
      });
      const view = chrome.extension
        .getViews()
        .find((v) => v.location.href === url);
      return (
        contexts.length === 1 &&
        view?.document.querySelectorAll(".social-button").length === 7
      );
    },
    side,
  );
  await until(article, (w) => innerWidth < w - 200, width);
  assert.equal(
    await home.evaluate(async () => (await chrome.sidePanel.getLayout()).side),
    "left",
  );
  report.singlePanel = true;
  await shot("painel");
  await article
    .locator("article p")
    .first()
    .evaluate((p) => getSelection().selectAllChildren(p));
  await press('[data-app="muse"]');
  await press(".muse-suggestion");
  await until(
    home,
    (url) => {
      const draft = chrome.extension
        .getViews()
        .find((v) => v.location.href === url)
        ?.document.querySelector(".muse-draft")?.value;
      return (
        draft?.includes("primeiras estrelas") && !draft.includes("correnteza")
      );
    },
    side,
  );
  report.excerptOnly = true;
  await shot("muse");
  await press(".muse-close");
  const custom = await home.evaluate(
    async () =>
      (await chrome.storage.local.get("apps")).apps.find(
        (a) => a.name === "Minha estante",
      )?.id,
  );
  assert(custom && /^[a-z0-9_-]+$/i.test(custom));
  await press('[data-app="' + custom + '"]');
  await until(
    home,
    async ({ shelf, reader, initialAppId }) => {
      const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(
        (t) => t.splitViewId >= 0,
      );
      return (
        tabs.length === 2 &&
        tabs[0].id === initialAppId &&
        tabs[0].url === shelf &&
        tabs[1].url === reader &&
        tabs[0].splitViewId === tabs[1].splitViewId &&
        tabs.every((t) => t.status === "complete")
      );
    },
    { shelf, reader, initialAppId },
  );
  assert.equal(ctx.pages().length, 3);
  assert.equal(app.url(), shelf);
  report.leftApp = true;
  report.reused = true;
  await article.evaluate(() => getSelection().removeAllRanges());
  await shot("divisao");
  await press('[aria-label="Encerrar divisão do app"]');
  await until(
    home,
    async () =>
      !(await chrome.tabs.query({ currentWindow: true })).some(
        (t) => t.splitViewId >= 0,
      ),
  );
  assert.equal(report.loads, 2);
  assert.equal(painted.size, 2);
  report.covers = painted.size;
  assert.equal(report.unexpected + report.crashes, 0);
  report.restored = true;
  report.finished = new Date().toISOString();
  report.ok = true;
  console.log(JSON.stringify(report));
} finally {
  channel.close();
  await test.close();
  clearTimeout(timer);
}
