// Driven by windows-panel.py on a disposable desktop. Check the positions of
// all native controllers while loopback servers hold their TLS handshakes.
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";
import { origin, ext } from "./browser.mjs";
import { websiteInventory } from "./inventory.mjs";
import path from "node:path";
assert.equal(process.platform, "win32");
const timer = setTimeout(() => process.exit(124), 135000);
const channel = createInterface({ input: process.stdin }),
  lines = channel[Symbol.asyncIterator]();
const address = (await lines.next()).value;
assert(
  /^ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-f0-9-]{36}$/.test(address),
);
const driver = await chromium.connectOverCDP(address, { timeout: 10000 });
const [ctx] = driver.contexts(),
  [page] = ctx.pages();
const report = {
  ...(path.basename(ext) === "dist"
    ? { development: true }
    : websiteInventory()),
  errors: [],
  checks: [],
};
const signal = async (msg) => {
  console.log(msg);
  assert.equal((await lines.next()).value, "ok");
};
const toolbar = async (name, click = true) => {
  console.log("toolbar " + JSON.stringify({ name, click }));
  const result = JSON.parse((await lines.next()).value);
  assert.ok(result.width > 0 && result.height > 0);
};
const sockets = new Set(),
  connected = new Set(),
  servers = [];
const addresses = [];
const click = (label) =>
  page.getByRole("button", { name: label, exact: true }).first().click();
const check = async (name, count) => {
  const target = await page.evaluate(
    ({ name, count }) => ({
      name,
      height: innerHeight,
      boxes:
        count === 0
          ? []
          : Array.from(document.querySelectorAll("[data-web]"), (el) => {
              const rect = el.getBoundingClientRect();
              return {
                x: Math.round(rect.left),
                y: Math.round(rect.top),
                w: Math.round(rect.width),
                h: Math.round(rect.height),
              };
            }),
    }),
    { name, count },
  );
  assert.equal(target.boxes.length, count);
  await signal(JSON.stringify(target));
  report.checks.push(name);
};
page.setDefaultTimeout(10000);
page.on("pageerror", (e) => report.errors.push(e.message));
try {
  await page.waitForURL((u) => u.href.startsWith(origin + "index.html"));
  await signal("ready");
  if (!page.url().endsWith("#espacos"))
    await page.goto(origin + "index.html#espacos");
  await page.waitForSelector(".os-home");
  await page.evaluate(() => document.fonts.ready.then(() => true));
  // Wait for a visible, hit-testable window control, including on a cold start.
  await toolbar("Meu espaço", false);
  await signal("pessoal");
  for (let index = 0; index < 4; index++) {
    const server = createServer((sock) => {
      connected.add(index);
      sockets.add(sock);
      sock.on("error", () => {});
      sock.on("close", () => sockets.delete(sock));
    });
    await new Promise((ok, no) =>
      server.once("error", no).listen(0, "127.0.0.1", ok),
    );
    servers.push(server);
    addresses.push("https://127.0.0.1:" + server.address().port + "/");
  }
  await click("Gaming");
  await page.waitForSelector(".os-stage-3");
  if (await page.locator(".os-control-side").count())
    await click("Recolher Orla Control");
  for (const [i, url] of addresses.entries()) {
    if (i === 3) {
      await check("tres", 3);
      await click("Quatro páginas");
      await page.waitForSelector(".os-stage-4");
    }
    await page
      .locator('[data-cell="' + i + '"] [title="Escolher página"]')
      .click();
    await page.getByLabel("Endereço HTTPS").fill(url);
    await click("Adicionar site");
    await page.locator('[data-web="' + i + '"]').waitFor();
  }
  const timeout = performance.now() + 14000;
  while (connected.size < 4 && performance.now() < timeout) await wait(100);
  if (connected.size !== 4)
    console.error(
      "Falha na grade de teste",
      await page.locator(".os-stage").innerText(),
    );
  assert.equal(connected.size, 4);
  assert.equal(ctx.pages().length, 1);
  // Seed only the disposable profile with local suggestions, without
  // sending a query to a search provider or opening a real website.
  await page.evaluate(async () => {
    for (let i = 0; i < 8; ++i) {
      const url = "https://twitch-" + i + ".orla.test/";
      await chrome.bookmarks.create({ title: "Twitch local " + i, url });
      await chrome.history.addUrl({ url });
    }
  });
  await check("grade", 4);
  await click("Maximizar página");
  await check("unica", 1);
  await click("Restaurar divisão");
  await check("restaurada", 4);
  await click("Gerenciar espaços");
  await click("Papel de parede");
  await check("modal", 0);
  await page.keyboard.press("Escape");
  await page.locator(".os-x").press("ArrowRight");
  await page.waitForSelector('.os-stage[style*="64%"]');
  await check("ajuste", 4);
  await toolbar("Orla Control");
  await page.waitForSelector(".os-control-side .os-control");
  assert(
    await page.evaluate(() => {
      const ctrl = document
        .querySelector(".os-control-side")
        .getBoundingClientRect();
      return [...document.querySelectorAll("[data-web]")].every(
        (v) => v.getBoundingClientRect().right <= ctrl.left,
      );
    }),
  );
  await wait(300);
  await check("controle", 4);
  await toolbar("Orla Control");
  await page.waitForSelector(".os-control-side", { state: "hidden" });
  await wait(240);
  await check("sem-controle", 4);
  for (const side of ["direita", "esquerda"]) {
    await toolbar("Mover barra para a " + side);
    await page.waitForFunction((side) => {
      const bounds = document
        .querySelector(".os-shell")
        .getBoundingClientRect();
      return side === "direita"
        ? bounds.left < 3 && innerWidth - bounds.right >= 30
        : bounds.left >= 30 && innerWidth - bounds.right < 3;
    }, side);
    await wait(200);
    await check(side, 4);
  }
  await ctx.route("https://estacao.orla.test/", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Estação</title>Estação<textarea></textarea>",
    }),
  );
  const next = ctx.waitForEvent("page");
  await page.evaluate(() =>
    chrome.tabs.create({ active: true, url: "https://estacao.orla.test/" }),
  );
  const other = await next;
  await other.waitForURL("https://estacao.orla.test/");
  assert.equal(
    await page.evaluate(async () => (await chrome.tabs.getCurrent()).active),
    false,
  );
  await check("outra-aba", 0);
  await page.bringToFront();
  await wait(200);
  await check("retorno", 4);
  await other.close();
  await click("Estudos");
  await page.waitForSelector(".os-article");
  await check("leitura", 0);
  await click("Gaming");
  await page.waitForSelector(".os-stage-4");
  await check("retomar", 4);
  await click("Três páginas");
  await page.waitForSelector(".os-stage-3");
  await check("assimetrica", 3);
  await click("Duas páginas");
  await page.waitForSelector(".os-stage-2");
  await check("duas", 2);
  await page.locator('[data-cell="0"] [title="Opções da página"]').click();
  await click("Alterar página");
  await page
    .locator("dialog")
    .getByRole("button", { name: "Caderno", exact: true })
    .click();
  await page.waitForSelector(".os-journal");
  await check("remover", 1);
  await click("Trabalho");
  await page.waitForSelector(".os-tasks");
  await check("trocar", 0);
  // Keep WebView2 entirely on loopback. Exercise both new modes through the
  // real menu, grid and native child windows without contacting real accounts.
  await page.evaluate(async (urls) => {
    const key = "orla.spaces.v1";
    const spaces = (await chrome.storage.local.get(key))[key];
    for (const id of ["conversation", "cinema"]) {
      const entry = spaces.list.find((s) => s.id === id);
      entry.slots = urls.map((url, index) =>
        index === 3 ? { type: "empty" } : { type: "site", url },
      );
    }
    await chrome.storage.local.set({ [key]: spaces });
  }, addresses);
  const source = await ctx.newPage();
  await source.goto("https://estacao.orla.test/");
  await source.locator("textarea").fill("Rascunho de teste");
  const since = await source.evaluate(() => performance.timeOrigin);
  await toolbar("Espaços de trabalho");
  await page.locator(".os-return:enabled").waitFor();
  await click("Conversa");
  await page.waitForSelector(".os-columns [data-web]");
  await check("conversa", 3);
  await click("Editar apps");
  await page.waitForSelector(".os-collection");
  await check("editar-apps", 0);
  await page.keyboard.press("Escape");
  await click("Cinema");
  await page.waitForSelector('[data-space="cinema"].os-shell [data-web]');
  await check("cinema", 3);
  await click("Editar sites");
  await page.waitForSelector(".os-collection");
  await check("editar-sites", 0);
  await page.keyboard.press("Escape");
  await click("Voltar à aba");
  await source.waitForFunction(() => !document.hidden);
  assert.equal(await source.evaluate(() => performance.timeOrigin), since);
  assert.equal(
    await source.locator("textarea").inputValue(),
    "Rascunho de teste",
  );
  assert.equal(ctx.pages().length, 2);
  await check("aba-anterior", 0);
  await source.close();
  await page.waitForSelector(".os-return:disabled");
  await click("Início");
  await page.waitForSelector(".home-canvas");
  await check("inicio", 0);
  assert.deepEqual(report.errors, []);
  assert.equal(ctx.pages().length, 1);
  report.loopbackDestinations = connected.size;
  report.ok = true;
  console.log(JSON.stringify(report));
} finally {
  for (const sock of sockets) sock.destroy();
  for (const server of servers) server.close();
  channel.close();
  await driver.close();
  clearTimeout(timer);
}
