/** Companion of windows-panel.py. Only use the fresh test instance it started. */
import { strict as assert } from "node:assert";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { origin, ext } from "./browser.mjs";
import { websiteInventory } from "./inventory.mjs";
import { railButton } from "./pane-controls.mjs";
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
  ...(path.basename(ext) === "dist"
    ? { development: true }
    : websiteInventory()),
  platform: process.platform,
  started: new Date().toISOString(),
  unexpected: 0,
  crashes: 0,
  loads: 0,
};
const reader = "https://leitura.orla.test/";
const shelf = "https://estante.orla.test/";
const agenda = "https://agenda.orla.test/";
const notes = "https://notas.orla.test/";
const demo = (
  title,
  color,
  rows,
) => `<!doctype html><html lang="pt-BR"><meta charset="UTF-8"><title>${title}</title><link rel="icon" href="data:,">
<style>body{margin:0;background:${color};color:#292339;font:16px/1.45 "Segoe UI",sans-serif}
main{max-width:540px;margin:auto;padding:30px}h1{font-weight:650;letter-spacing:-1px;font-size:29px;margin:3px 0 16px}
p{border-bottom:1px solid #25123622;padding:12px 0;margin:0}b{font-size:13px;display:inline-block;min-width:75px;color:#754980}
small{color:#6c5278;letter-spacing:.1em;text-transform:uppercase;font-size:10px;font-weight:700}</style>
<main><small>Exemplo local</small><h1>${title}</h1>${rows.map((row) => `<p><b>${row[0]}</b>${row[1]}</p>`).join("")}</main></html>`;
const documents = new Map([
  [
    agenda,
    demo("Minha agenda", "#eef2f8", [
      ["09h00", "Clube de leitura"],
      ["14h30", "Visita ao farol"],
      ["17h00", "Passeio de barco"],
    ]),
  ],
  [
    notes,
    demo("Notas de viagem", "#fff3eb", [
      ["01", "Fotografar a baía ao entardecer"],
      ["02", "Levar o caderno de desenho"],
      ["03", "Separar os livros para o passeio"],
    ]),
  ],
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
  await button("Abrir painel de abas").waitFor();
  await shot("adicionar");
  await button("Adicionar à barra").click();
  await home.getByTitle("Retirar Minha estante").waitFor();
  await button("Abrir painel de abas").click();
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
  await home.evaluate(async () =>
    chrome.sidePanel.close({
      windowId: (await chrome.windows.getCurrent()).id,
    }),
  );
  await article.evaluate(() => getSelection().removeAllRanges());
  await article.bringToFront();
  await railButton(article, "Minha estante", false);
  await shot("compacta");
  await railButton(article, "Ocultar barra do Orla");
  await railButton(article, "Mostrar barra do Orla", false);
  await shot("oculta");
  await railButton(article, "Mostrar barra do Orla");
  await railButton(article, "Minha estante");
  const layout = async (mode) =>
    until(
      home,
      async ({ mode, shelf, reader, initialAppId }) => {
        const main = await chrome.windows.getCurrent({ populate: true });
        const all = await chrome.windows.getAll({ populate: true });
        const popup = all.find(
          (w) =>
            w.type === "popup" && w.tabs.some((t) => t.id === initialAppId),
        );
        if (
          !popup ||
          !main.tabs.some((t) => t.url === reader) ||
          main.tabs.some((t) => t.url === shelf || t.splitViewId >= 0) ||
          main.tabs.length !== 2 ||
          popup.tabs.length !== 1 ||
          popup.tabs[0].url !== shelf
        )
          return false;
        if (mode === "left")
          return popup.left < main.left + 120 && popup.width < main.width * 0.7;
        if (mode === "right")
          return (
            popup.left > main.left + main.width * 0.4 &&
            popup.width < main.width * 0.7
          );
        if (mode === "split") return popup.left >= main.left + main.width - 12;
        return popup.state === "minimized" && main.width > 1250;
      },
      { mode, shelf, reader, initialAppId },
      { timeout: 9500 },
    );
  await layout("left");
  assert.equal(ctx.pages().length, 3);
  assert.equal(app.url(), shelf);
  report.leftApp = true;
  report.reused = true;
  await railButton(app, "Mover para a direita", false);
  await shot("esquerda");
  await railButton(app, "Mover para a direita");
  await layout("right");
  await shot("direita");
  await railButton(app, "Dividir páginas");
  await layout("split");
  await shot("divisao");
  await home.evaluate(
    async ([notes, agenda]) => {
      const { apps } = await chrome.storage.local.get("apps");
      await chrome.storage.local.set({
        apps: [
          { name: "Notas", id: "custom-notas", url: notes },
          { name: "Agenda", id: "custom-agenda", url: agenda },
          ...apps,
        ],
      });
    },
    [notes, agenda],
  );
  for (const [name, url] of [
    ["Notas", notes],
    ["Agenda", agenda],
  ]) {
    const [child] = await Promise.all([
      ctx.waitForEvent("page", { timeout: 8500 }),
      railButton(article, name),
    ]);
    await child.waitForURL(url);
    await child.locator("main").waitFor();
  }
  await until(home, async () => {
    const all = await chrome.windows.getAll({ populate: true });
    if (
      all.length !== 4 ||
      all.find((w) => w.type === "normal")?.tabs.length !== 2 ||
      all.filter((w) => w.type === "popup" && w.tabs.length === 1).length !== 3
    )
      return false;
    return all.every((w, i) =>
      all
        .slice(i + 1)
        .every(
          (v) =>
            w.left + w.width <= v.left + 12 ||
            v.left + v.width <= w.left + 12 ||
            w.top + w.height <= v.top + 12 ||
            v.top + v.height <= w.top + 12,
        ),
    );
  });
  await shot("quatro");
  await railButton(article, "Recolher painéis");
  await layout("restored");
  report.rightApp = report.split = report.noExtraTabs = true;
  assert.equal(report.loads, 4);
  report.pages = 4;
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
