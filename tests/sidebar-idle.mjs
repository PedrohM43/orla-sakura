import { displayedPane, parkedPanes } from "./pane-controls.mjs";
// End-to-end idle test. Keep the standard alarm, clock and discard policy.
// Both destinations are local Playwright fixtures. No account or API is used.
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

const pilot = process.argv.includes("--pilot");
const installed = websiteInventory();
const native =
  JSON.parse(fs.readFileSync(path.resolve(ext, "../BUILD.json"))).engine ===
  "Chromium + Orla";
const folder = pilot ? ".cache" : native ? "artifacts/linux-fork" : "artifacts";
const file = path.join(
  folder,
  pilot ? "sidebar-idle-pilot.json" : "sidebar-idle.json",
);
fs.mkdirSync(folder, { recursive: true });
if (!pilot)
  assert(!fs.existsSync(file), "Preserve the previous idle report first");
const apps = socialApps.filter(({ id }) =>
  ["whatsapp", "discord"].includes(id),
);
const [draft, control] = apps;
assert.deepEqual(
  apps.map((a) => a.id),
  ["whatsapp", "discord"],
);
const minutes = pilot ? 1 : 30;
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-app-idle-"));
const info = {
  ...installed,
  platform: process.platform,
  started: new Date().toISOString(),
  sources: Object.fromEntries(
    [
      "tests/sidebar-idle.mjs",
      "core/apps.ts",
      "core/settings.ts",
      "core/worker.ts",
      "core/content.ts",
    ].map((f) => [f, digest(f)]),
  ),
  offline: true,
  minutes,
  pilot,
  loads: { whatsapp: 0, discord: 0 },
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
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    viewport: null,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--screen-info={1920x1080}",
      "--remote-debugging-pipe",
      "--window-size=1536,960",
      "--host-resolver-rules=MAP * ~NOTFOUND",
      "about:blank",
    ],
  });
  const watch = (page) => {
    page.on("crash", () => info.crashes++);
    page.on("pageerror", () => info.pageErrors++);
  };
  const home = ctx.pages()[0];
  watch(home);
  ctx.on("page", watch);
  await ctx.route(/^https?:\/\//, async (route) => {
    const req = route.request(),
      app = apps.find((a) => a.url === req.url());
    if (app && req.isNavigationRequest() && req.method() === "GET") {
      info.loads[app.id]++;
      return route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<!doctype html><link rel="icon" href="data:,"><title>Teste ${app.id}</title><div contenteditable role="textbox" aria-label="Rascunho"></div>`,
      });
    }
    info.outsideRequests++;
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
      (prefs?.mode ?? "standard") === "standard" &&
      (await chrome.alarms.get("orla-sleep"))?.periodInMinutes === 1
    );
  });
  if (pilot)
    await home.evaluate(async () => {
      const { prefs } = await chrome.storage.local.get("prefs");
      await chrome.storage.local.set({ prefs: { ...prefs, sleep: 1 } });
    });
  const homeId = await home.evaluate(
    async () => (await chrome.tabs.getCurrent()).id,
  );
  const icon = (app) => home.locator(`button[data-app="${app.id}"]`);
  const visiblePanel = (app) =>
    until(home, displayedPane, { homeId, url: app.url });
  const open = async (app) => {
    const [page] = await Promise.all([
      ctx.waitForEvent("page", { timeout: 60000 }),
      icon(app).click(),
    ]);
    await page.waitForURL(app.url, { waitUntil: "domcontentloaded" });
    const id = await visiblePanel(app);
    await page.bringToFront();
    await page.getByRole("textbox").click();
    return { page, id };
  };
  const restoreHome = async () => {
    await home.bringToFront();
    await home
      .getByRole("button", { name: "Recolher painéis", exact: true })
      .click();
    await until(home, parkedPanes, { homeId });
  };
  const written = await open(draft);
  const field = written.page.getByRole("textbox");
  const text = "Olá, volto depois da pausa.";
  await field.fill(text);
  await until(
    home,
    async (id) =>
      Object.entries(await chrome.storage.session.get(null)).some(
        ([k, v]) => k.startsWith("busy:" + id + ":") && v === true,
      ),
    written.id,
  );
  await restoreHome();
  // The idle control is a regular tab. A minimized panel's sole tab
  // remains active according to Chromium.
  const blankPage = await ctx.newPage();
  await blankPage.goto(control.url, { waitUntil: "domcontentloaded" });
  await blankPage.getByRole("textbox").waitFor();
  await home.bringToFront();
  const blank = await until(
    home,
    async (url) =>
      (await chrome.tabs.query({ currentWindow: true })).find(
        (tab) => tab.url === url && !tab.active && tab.status === "complete",
      ),
    control.url,
  );
  const ids = {
    draftId: written.id,
    controlId: blank.id,
    homeId,
    controlURL: control.url,
  };
  const changes = await home.evaluate(
    async ({ draftId, controlId }) =>
      Promise.all(
        [draftId, controlId].map(
          async (id) =>
            (
              await chrome.tabs.sendMessage(
                id,
                { cmd: "metrics" },
                { frameId: 0 },
              )
            ).changed,
        ),
      ),
    ids,
  );
  assert.deepEqual(changes, [true, false]);
  const start = performance.now();
  const sample = async () => {
    const state = await home.evaluate(
      async ({ homeId, draftId, controlURL }) => {
        const tabs = await chrome.tabs.query({});
        const a = tabs.find((t) => t.id === draftId),
          b = tabs.find((t) => t.url === controlURL);
        return {
          tabs: tabs.length,
          home: tabs.some((t) => t.id === homeId && t.active),
          draftReady:
            !!a &&
            !a.discarded &&
            a.windowId !== tabs.find((t) => t.id === homeId)?.windowId &&
            a.status === "complete",
          controlSuspended: b?.discarded,
          inactive:
            !!b && !b.active && tabs.every((t) => !(t.splitViewId >= 0)),
          draftAge: Math.floor((Date.now() - a?.lastAccessed) / 1000),
        };
      },
      ids,
    );
    state.seconds = Math.floor((performance.now() - start) / 1000);
    assert(
      state.tabs === 3 && state.home && state.draftReady && state.inactive,
    );
    assert.equal(info.crashes + info.pageErrors + info.outsideRequests, 0);
    return state;
  };
  const record = (state) => {
    info.checkpoints.push(state);
    console.log(
      "Idle",
      state.seconds,
      "s. Draft ready",
      state.draftReady,
      "control suspended",
      state.controlSuspended,
    );
  };
  const targets = pilot ? [0, 45] : [0, 300, 900, 1500, 1740];
  for (const seconds of targets) {
    await delay(Math.max(0, start + seconds * 1000 - performance.now()));
    const state = await sample();
    record(state);
    assert.equal(
      state.controlSuspended,
      false,
      "The control was suspended too early",
    );
  }
  const deadline = start + (minutes + 4) * 60000;
  let last = info.checkpoints.at(-1);
  do {
    await delay(5000);
    last = await sample();
    if (last.controlSuspended) break;
  } while (performance.now() < deadline);
  record(last);
  assert(
    last.controlSuspended,
    "An untouched tab was never suspended by the alarm",
  );
  assert(last.draftAge >= minutes * 60 && last.seconds >= minutes * 60 - 5);
  await icon(draft).click();
  assert.equal(await visiblePanel(draft), written.id);
  assert.equal(await field.innerText(), text);
  info.unchangedDraft = true;
  await restoreHome();
  // Reactivating a discarded tab may give it a different identifier.
  const restored = await home.evaluate(
    async (url) =>
      (await chrome.tabs.query({ currentWindow: true })).find(
        (t) => t.url === url,
      ).id,
    control.url,
  );
  await home.evaluate(
    (id) => chrome.tabs.update(id, { active: true }),
    restored,
  );
  await until(
    home,
    async (id) => {
      const tab = await chrome.tabs.get(id);
      return (
        !tab.discarded &&
        tab.status === "complete" &&
        tab.title === "Teste discord"
      );
    },
    restored,
  );
  assert.deepEqual(info.loads, { whatsapp: 1, discord: 2 });
  info.controlReloaded = true;
  await home.bringToFront();
  const final = await sample();
  assert.equal(final.controlSuspended, false);
  assert.equal(await field.innerText(), text);
  info.finalTabs = final.tabs;
  await ctx.close();
  ctx = undefined;
  assert.equal(info.crashes + info.pageErrors + info.outsideRequests, 0);
  assert.deepEqual(websiteInventory(), installed);
  info.ok = true;
  console.log(
    "OK automatic suspension, unchanged draft, control reloaded in its regular tab",
  );
} finally {
  await ctx?.close();
  info.finished = new Date().toISOString();
  fs.writeFileSync(file, JSON.stringify(info, null, 2) + "\n", {
    flag: pilot ? "w" : "wx",
  });
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 6,
    retryDelay: 300,
  });
}
