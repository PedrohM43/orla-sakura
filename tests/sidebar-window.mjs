// Exercise the compiled rail on a real browser window in a disposable Xvfb
// display. The documents are local fixtures and contain only synthetic data.
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { socialApps } from "../core/apps.ts";
import { engine, ext, flags, origin } from "./browser.mjs";
import { websiteInventory, digest } from "./inventory.mjs";
import { until } from "./until.mjs";

assert.equal(process.platform, "linux");
const display = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
assert(display);
const pid = fs.readFileSync("/tmp/.X" + display + "-lock", "utf8").trim();
assert.equal(fs.readFileSync("/proc/" + pid + "/comm", "utf8").trim(), "Xvfb");
const initial = websiteInventory();
assert.equal(
  JSON.parse(fs.readFileSync(path.resolve(ext, "../BUILD.json"))).engine,
  "Chromium + Orla",
);
const pilot = process.argv.includes("--pilot");
const file = pilot
  ? ".cache/sidebar-window-pilot.json"
  : "artifacts/linux-fork/sidebar-window.json";
fs.mkdirSync(path.dirname(file), { recursive: true });
if (!pilot) assert(!fs.existsSync(file), "Keep the previous run");
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-rail-window-"));
const rail = origin + "rail.html";
const urls = Object.fromEntries(
  socialApps
    .filter((a) => ["whatsapp", "discord"].includes(a.id))
    .map((a) => [a.id, a.url]),
);
urls.article = "https://article.orla.test/";
const data = {
  ...initial,
  platform: process.platform,
  started: new Date().toISOString(),
  pilot,
  sourceSHA256: digest("tests/sidebar-window.mjs"),
  offline: true,
  display: "Xvfb",
  loads: { whatsapp: 0, discord: 0, article: 0 },
  outsideRequests: 0,
  crashes: 0,
  pageErrors: 0,
  checkpoints: [],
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
    headless: false,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    viewport: null,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--remote-debugging-pipe",
      "--window-size=1480,920",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "about:blank",
    ],
  });
  const watch = (p) => {
    p.on("crash", () => data.crashes++);
    p.on("pageerror", () => data.pageErrors++);
  };
  const home = ctx.pages()[0] ?? (await ctx.waitForEvent("page"));
  watch(home);
  ctx.on("page", watch);
  await ctx.route(/^https?:\/\//, async (route) => {
    const req = route.request(),
      key = Object.keys(urls).find((k) => urls[k] === req.url());
    if (key && req.isNavigationRequest() && req.method() === "GET") {
      data.loads[key]++;
      const content =
        key === "article"
          ? "<article><h1>Nascer do sol</h1><p>O farol ilumina a praia.</p></article>"
          : '<div role="textbox" aria-label="Mensagem" contenteditable></div>';
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body:
          '<!doctype html><link rel="icon" href="data:,"><title>Teste ' +
          key +
          "</title>" +
          content,
      });
    }
    data.outsideRequests++;
    await route.abort();
  });
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html", { timeout: 60000 });
  await until(home, async () => {
    const { policyError, prefs } = await chrome.storage.local.get([
      "policyError",
      "prefs",
    ]);
    return (
      policyError === "" &&
      (prefs?.sleep ?? 30) === 30 &&
      (await chrome.alarms.get("orla-sleep"))?.periodInMinutes === 1
    );
  });
  if (pilot)
    await home.evaluate(async () => {
      const { prefs } = await chrome.storage.local.get("prefs");
      await chrome.storage.local.set({ prefs: { ...prefs, sleep: 1 } });
    });
  const width = await home.evaluate(() => innerWidth);
  const article = await ctx.newPage();
  await article.goto(urls.article);
  await article.bringToFront();
  const full = async () =>
    until(
      article,
      (w) => Math.abs(innerWidth - w + 64) <= 1 && innerWidth,
      width,
    );
  data.railWidth = width - (await full());
  console.log("Rail width", data.railWidth);
  const click = (selector) =>
    until(
      home,
      async ({ rail, selector }) => {
        const docs = await chrome.runtime.getContexts({ documentUrls: [rail] });
        if (docs.length !== 1) return false;
        const view = chrome.extension
          .getViews()
          .find((v) => v.location.href === rail);
        const btn = view?.document.querySelector(selector);
        if (!btn || btn.disabled || !btn.checkVisibility()) return false;
        btn.click();
        return true;
      },
      { rail, selector },
    );
  const pair = (id) =>
    until(
      home,
      async ({ id, urls }) => {
        const items = (await chrome.tabs.query({ currentWindow: true })).filter(
          (t) => t.splitViewId >= 0,
        );
        return (
          items.length === 2 &&
          items[0].url === urls[id] &&
          items[1].url === urls.article &&
          items[0].splitViewId === items[1].splitViewId &&
          items[0].id
        );
      },
      { id, urls },
    );
  const open = (id) => click('[data-app="' + id + '"]');
  const close = async () => {
    await article.bringToFront();
    await click('[aria-label="Encerrar divisão do app"]');
    await until(
      home,
      async (url) => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        return (
          tabs.every((t) => !(t.splitViewId >= 0)) &&
          tabs.some((t) => t.url === url && t.active)
        );
      },
      urls.article,
    );
    await full();
  };
  const create = async (id) => {
    const [page] = await Promise.all([
      ctx.waitForEvent("page", { timeout: 45000 }),
      open(id),
    ]);
    await page.waitForURL(urls[id], { waitUntil: "domcontentloaded" });
    const tab = await pair(id);
    await page.bringToFront();
    await page.getByRole("textbox").click();
    return { page, tab };
  };
  const draft = await create("whatsapp");
  const message = "Volto depois de ler o artigo.";
  const field = draft.page.getByRole("textbox");
  await field.fill(message);
  await until(
    home,
    async (id) =>
      Object.entries(await chrome.storage.session.get(null)).some(
        ([k, v]) => k.startsWith("busy:" + id + ":") && v === true,
      ),
    draft.tab,
  );
  await close();
  await create("discord");
  await close();
  const start = performance.now();
  const check = async (split) => {
    const result = await home.evaluate(
      async ({ rail, urls, tab }) => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const app = tabs.find((t) => t.id === tab),
          other = tabs.find((t) => t.url === urls.discord);
        return {
          tabs: tabs.length,
          rails: (await chrome.runtime.getContexts({ documentUrls: [rail] }))
            .length,
          articleActive: tabs.some((t) => t.url === urls.article && t.active),
          split: tabs.filter((t) => t.splitViewId >= 0).length,
          draftReady: !!app && !app.discarded && app.status === "complete",
          controlSuspended: other?.discarded,
        };
      },
      { rail, urls, tab: draft.tab },
    );
    result.seconds = Math.floor((performance.now() - start) / 1000);
    assert(
      result.tabs === 4 &&
        result.rails === 1 &&
        result.articleActive &&
        result.draftReady &&
        result.split === (split ? 2 : 0),
    );
    assert.equal(data.crashes + data.pageErrors + data.outsideRequests, 0);
    return result;
  };
  const at = (seconds) =>
    delay(Math.max(0, start + seconds * 1000 - performance.now()));
  const record = (s) => {
    data.checkpoints.push(s);
    console.log(
      "At",
      s.seconds,
      "s, draft",
      s.draftReady,
      "controls",
      s.controlSuspended,
      "split",
      s.split,
    );
  };
  for (const seconds of pilot ? [0, 45] : [0, 300, 900, 1500, 1740]) {
    await at(seconds);
    const s = await check(false);
    record(s);
    assert.equal(s.controlSuspended, false);
  }
  let suspended;
  do {
    await delay(5000);
    suspended = await check(false);
  } while (
    !suspended.controlSuspended &&
    suspended.seconds < (pilot ? 240 : 2040)
  );
  record(suspended);
  assert.equal(suspended.controlSuspended, true);
  await open("discord");
  const restored = await pair("discord");
  await home.evaluate(
    (id) => chrome.tabs.update(id, { active: true }),
    restored,
  );
  await until(
    home,
    async (id) => {
      const t = await chrome.tabs.get(id);
      return (
        !t.discarded && t.status === "complete" && t.title === "Teste discord"
      );
    },
    restored,
  );
  await close();
  await open("whatsapp");
  assert.equal(await pair("whatsapp"), draft.tab);
  await article.bringToFront();
  assert.equal(await field.innerText(), message);
  for (const seconds of pilot
    ? [suspended.seconds + 8]
    : [2100, 2700, 3300, 3600]) {
    await at(seconds);
    const s = await check(true);
    record(s);
    assert.equal(await pair("whatsapp"), draft.tab);
    assert.equal(await field.innerText(), message);
    assert(
      await article.evaluate(() => !document.querySelector("iframe,webview")),
    );
  }
  await close();
  data.final = await check(false);
  assert.deepEqual(data.loads, { article: 1, whatsapp: 1, discord: 2 });
  assert.equal(await field.innerText(), message);
  await ctx.close();
  ctx = undefined;
  assert.deepEqual(websiteInventory(), initial);
  assert.equal(data.crashes + data.pageErrors + data.outsideRequests, 0);
  data.ok = true;
  console.log("OK rail, article, suspension, reload, retained draft and split");
} finally {
  await ctx?.close();
  data.finished = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", {
    flag: pilot ? "w" : "wx",
  });
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 400,
  });
}
