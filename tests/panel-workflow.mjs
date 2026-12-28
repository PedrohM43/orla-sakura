// Exercise the real extension panel in a clean browser. All documents in
// this test are fixtures. There is no external DNS or API connection.
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { browser, ext, origin } from "./browser.mjs";
import { digest, websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";

const installed = websiteInventory();
const native =
  JSON.parse(fs.readFileSync(path.resolve(ext, "../BUILD.json"))).engine ===
  "Chromium + Orla";
const folder = native ? "artifacts/linux-fork" : "artifacts";
fs.mkdirSync(folder, { recursive: true });
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-panel-workflow-"));
const article = "https://reader.orla.test/article";
const app = "https://web.whatsapp.com/";
const fixtures = {
  [article]:
    '<title>Leitura local</title><article><p id="excerpt">A luz do farol reapareceu quando o barco chegou à ilha, pouco antes do anoitecer.</p><p>Outras linhas.</p><form><p>FICHA_INTERNA</p><input value="CONTEUDO_PRIVADO"></form></article>',
  [app]:
    '<title>Mensagens de teste</title><main><p>MENSAGEM_RESERVADA</p><textarea aria-label="Mensagem"></textarea></main>',
};
const report = {
  ...installed,
  started: new Date().toISOString(),
  platform: process.platform,
  ok: false,
  sourceSHA256: digest("tests/panel-workflow.mjs"),
  offline: true,
  articleLoads: 0,
  appLoads: 0,
  unexpected: 0,
};
let ctx;
try {
  fs.mkdirSync(path.join(profile, "Default"));
  fs.copyFileSync(
    "core/preferences.json",
    path.join(profile, "Default/Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  const session = await browser({
    root: profile,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--window-size=1536,960"],
  });
  ctx = session.ctx;
  const home = session.page;
  await ctx.route(/^https?:\/\//, (route) => {
    const req = route.request(),
      url = req.url();
    if (
      !Object.hasOwn(fixtures, url) ||
      req.method() !== "GET" ||
      !req.isNavigationRequest()
    ) {
      report.unexpected++;
      return route.abort();
    }
    if (url === article) report.articleLoads++;
    else report.appLoads++;
    return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: '<!doctype html><link rel="icon" href="data:,">' + fixtures[url],
    });
  });
  await home.waitForURL(origin + "index.html");
  await until(
    home,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const side = origin + "panel.html";
  const panel = async (open) =>
    until(
      home,
      async ({ side, open }) => {
        const contexts = await chrome.runtime.getContexts({
          contextTypes: ["SIDE_PANEL"],
          documentUrls: [side],
        });
        const view = chrome.extension
          .getViews()
          .find((v) => v.location.href === side);
        return open
          ? contexts.length === 1 &&
              view?.document.querySelectorAll(".social-button").length === 6
          : !contexts.length && !view;
      },
      { side, open },
    );
  const click = (selector) =>
    until(
      home,
      ({ side, selector }) => {
        const view = chrome.extension
          .getViews()
          .find((v) => v.location.href === side);
        const button = view?.document.querySelector(selector);
        if (!button || button.disabled || !button.checkVisibility())
          return false;
        button.click();
        return true;
      },
      { side, selector },
    );
  const button = (name) =>
    home.getByRole("button", { name, exact: true }).first().click();
  const reader = await ctx.newPage();
  await reader.goto(article);
  await home.bringToFront();
  await button("Adicionar aplicativo");
  await button("Abrir painel de abas");
  await panel(true);
  await home.locator(".app-rail").waitFor({ state: "hidden" });
  assert.equal(
    await home.evaluate(async () => (await chrome.sidePanel.getLayout()).side),
    "left",
  );
  report.singlePanel = true;
  console.log("OK single left panel");
  await reader.bringToFront();
  await until(
    home,
    async (url) =>
      (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
        ?.url === url,
    article,
  );
  const [message] = await Promise.all([
    ctx.waitForEvent("page"),
    click('[data-app="whatsapp"]'),
  ]);
  await message.waitForURL(app, { waitUntil: "domcontentloaded" });
  const split = () =>
    until(
      home,
      async ({ article, app }) => {
        const owner = await chrome.windows.getCurrent({ populate: true });
        const key = "panes:" + owner.id;
        const ws = (await chrome.storage.session.get(key))[key];
        const entry = ws?.items.find((x) => x.id === "whatsapp");
        if (!entry || !ws.visible.includes(entry.id)) return false;
        const side = await chrome.windows.get(entry.win, { populate: true });
        const page = owner.tabs.find((t) => t.url === article);
        return (
          owner.tabs.length === 2 &&
          !owner.tabs.some((t) => t.url === app || t.splitViewId >= 0) &&
          side.tabs.length === 1 &&
          side.tabs[0].url === app &&
          side.tabs[0].id === entry.tab &&
          page && { app: entry.tab, reader: page.id, window: entry.win }
        );
      },
      { article, app },
    );
  const original = await split();
  report.leftApp = true;
  const field = message.getByLabel("Mensagem");
  await field.fill("RASCUNHO_RESERVADO");
  await reader.bringToFront();
  await reader
    .locator("#excerpt")
    .evaluate((node) => getSelection().selectAllChildren(node));
  await until(
    home,
    async (id) =>
      (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
        ?.id === id,
    original.reader,
  );
  await click('[data-app="muse"]');
  await click(".muse-suggestion");
  const text = await until(
    home,
    (side) =>
      chrome.extension
        .getViews()
        .find((v) => v.location.href === side)
        ?.document.querySelector(".muse-draft")?.value || false,
    side,
  );
  assert(text.includes("luz do farol"));
  assert(
    !/MENSAGEM_RESERVADA|RASCUNHO_RESERVADO|FICHA_INTERNA|CONTEUDO_PRIVADO|Outras linhas|reader\.orla\.test/.test(
      text,
    ),
  );
  assert.deepEqual(await split(), original);
  report.excerptOnly = true;
  console.log("OK active selection isolated from the app overlay");
  await click(".muse-close");
  await click('[aria-label="Recolher painéis"]');
  await until(
    home,
    async (ids) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const pane = await chrome.windows.get(ids.window, { populate: true });
      return (
        tabs.length === 2 &&
        tabs.every((t) => !(t.splitViewId >= 0)) &&
        tabs.some((t) => t.id === ids.reader && t.active) &&
        !tabs.some((t) => t.id === ids.app) &&
        pane.state === "minimized" &&
        pane.tabs[0].id === ids.app
      );
    },
    original,
  );
  await panel(true);
  assert.equal(await field.inputValue(), "RASCUNHO_RESERVADO");
  assert.equal(
    await reader.evaluate(
      () => document.querySelectorAll("iframe,webview").length,
    ),
    0,
  );
  report.restored = true;
  await home.bringToFront();
  await home.evaluate(async () =>
    chrome.sidePanel.close({
      windowId: (await chrome.windows.getCurrent()).id,
    }),
  );
  await panel(false);
  await home.locator(".app-rail").waitFor({ state: "visible" });
  assert.equal(report.unexpected, 0);
  assert.equal(report.articleLoads, 1);
  assert.equal(report.appLoads, 1);
  await ctx.close();
  ctx = undefined;
  assert.deepEqual(websiteInventory(), installed);
  report.ok = true;
  console.log("OK panel, overlay, unsent local draft, focus and restored rail");
} finally {
  await ctx?.close();
  report.finished = new Date().toISOString();
  fs.writeFileSync(
    path.join(folder, "panel-workflow.json"),
    JSON.stringify(report, null, 2) + "\n",
  );
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 300,
  });
}
