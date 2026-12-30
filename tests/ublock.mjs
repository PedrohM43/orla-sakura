// Exercise both split extension backgrounds against the same local article.
// No ad, tracking, or control hostname is resolved outside this process.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { origin } from "./browser.mjs";
import {
  privateBrowser,
  privateWindow,
  engineID,
  engineOrigin,
} from "./private-browser.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const ads = [
  "pagead2.googlesyndication.com",
  "ad.doubleclick.net",
  "ads.lore.orla.test",
];
const ordinary = "leitura.orla.test",
  hidden = "privado.orla.test";
const cdn = "cdn.orla.test";
const seen = [];
const server = createServer((req, res) => {
  const host = req.headers.host.split(":")[0];
  res.setHeader("Cache-Control", "no-store");
  if (req.url.endsWith(".js")) {
    seen.push(host);
    res.setHeader("Content-Type", "text/javascript");
    res.end("(window.loaded ||= []).push(" + JSON.stringify(host) + ");");
    return;
  }
  const scripts = [cdn, ...ads]
    .map(
      (name, i) =>
        '<script src="http://' +
        name +
        ":" +
        server.address().port +
        "/a" +
        i +
        '.js"></script>',
    )
    .join("");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    '<!doctype html><title>Leitura · Orla</title><style>body{margin:0;background:#f8f4ee;color:#1d2b3a;font:18px/1.6 Georgia}article{max-width:580px;padding:8% 12%}b{color:#973e25;letter-spacing:3px;font:600 12px system-ui}h1{font-size:40px;line-height:1.23} .ad_banner{display:block}</style><article><b>MARÉ ALTA &nbsp; / &nbsp; CRÔNICA</b><h1>A última travessia</h1><p>O sol já tocava a linha do mar quando meu avô me passou o leme pela primeira vez.</p><div class="ad_banner">Patrocinado</div><p>O vento mudou. Apontei o barco para o píer, mas a correnteza me levava na direção das pedras.</p></article>' +
      scripts,
  );
});
const args = [
  "--host-resolver-rules=MAP *.orla.test 127.0.0.1,MAP *.googlesyndication.com 127.0.0.1,MAP *.doubleclick.net 127.0.0.1,MAP * ~NOTFOUND",
];
const message = (p, tabId) =>
  p.evaluate(
    (tabId) =>
      chrome.runtime.sendMessage({
        cmd: "orla-ublock",
        action: "status",
        tabId,
      }),
    tabId,
  );
const waitEngine = (p, enabled = true) =>
  until(
    p,
    async (enabled) => {
      const s = await chrome.runtime.sendMessage({
        cmd: "orla-ublock",
        action: "status",
      });
      return s?.ready && s.enabled === enabled && s;
    },
    enabled,
  );
const shots = process.env.ORLA_SHIELD_SHOTS;
const report = {};
let current;
async function shot(page, name) {
  if (!shots) return;
  fs.mkdirSync(shots, { recursive: true });
  await page.mouse.move(8, 1);
  await page.screenshot({
    path: path.join(shots, name + ".png"),
    animations: "disabled",
  });
}
async function inTab(ctx, home, url) {
  const event = ctx.waitForEvent("page");
  const id = await home.evaluate(
    async (url) => (await chrome.tabs.create({ url })).id,
    url,
  );
  return { tab: await event, id };
}
async function visit(home, host, blocked) {
  seen.length = 0;
  const url = "http://" + host + ":" + server.address().port + "/article";
  const { tab, id } = await inTab(current.ctx, home, url);
  await tab.waitForLoadState();
  await tab.locator("article").waitFor();
  await tab
    .locator(".ad_banner")
    .waitFor({ state: blocked ? "hidden" : "visible", timeout: 8000 });
  await wait(720);
  const delivered = await tab.evaluate(() => window.loaded);
  assert.deepEqual(delivered, blocked ? [cdn] : [cdn, ...ads], host);
  assert.deepEqual([...seen].sort(), delivered.slice().sort());
  let status;
  for (let n = 0; n < 24; n++) {
    status = await message(home, id);
    if (!blocked || status?.page >= ads.length) break;
    await wait(180);
  }
  if (blocked) assert.equal(status?.page, ads.length, JSON.stringify(status));
  return { tab, id, status };
}
async function openDrawer(tab) {
  for (let retry = 0; retry < 100; retry++) {
    for (const frame of tab.frames()) {
      if (
        frame.url().startsWith(origin + "surface.html") &&
        (await frame
          .locator(".origin-tools")
          .isVisible()
          .catch(() => false))
      )
        return frame;
    }
    if (retry === 5) await railButton(tab, "Bloqueador de anúncios");
    await wait(90);
  }
  throw Error("Escudo com uBlock não apareceu na barra.");
}
async function checkPageCount(frame) {
  // The drawer can render profile data before the active tab's count arrives.
  const counter = frame.locator(".shield-numbers b").first();
  await counter
    .filter({ hasText: new RegExp("^" + ads.length + "$") })
    .waitFor({ state: "visible", timeout: 5500 });
  assert.equal(await counter.textContent(), String(ads.length));
}
async function powered(home, val) {
  await home.evaluate(async (on) => {
    const { prefs } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({ prefs: { ...prefs, adBlock: on } });
  }, val);
  await waitEngine(home, val);
}
async function main() {
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  current = await privateBrowser({
    full: true,
    viaEscudo: true,
    onSetup: (page) => shot(page, "escudo-permissoes"),
    args,
  });
  const { ctx, page } = current;
  await until(
    page,
    async () =>
      (await chrome.declarativeNetRequest.getEnabledRulesets())
        .sort()
        .join(",") === "base,threat",
  );
  const regular = await waitEngine(page);
  assert.equal(regular.incognito, false);
  assert.equal(regular.incognitoAllowed, true);
  assert(regular.lists > 3);
  report.version = regular.version;
  await until(
    page,
    async () =>
      (await chrome.declarativeNetRequest.getEnabledRulesets())
        .sort()
        .join(",") === "base,threat",
  );
  // With the global switch off, all 3 scripts and the banner must load.
  await powered(page, false);
  const control = await visit(page, ordinary, false);
  await control.tab.close();
  await powered(page, true);
  console.log("Controle sem bloqueio e retomada OK");
  const pub = await visit(page, ordinary, true);
  report.regular = pub.status;
  const frame = await openDrawer(pub.tab);
  await checkPageCount(frame);
  assert(await frame.getByText("Permitido em guias anônimas").isVisible());
  await shot(pub.tab, "escudo-comum");
  await frame
    .getByRole("switch", {
      name: "Bloquear anúncios em " + ordinary,
      exact: true,
    })
    .click();
  await frame.getByText(/Bloqueio pausado/).waitFor();
  await wait(550);
  await pub.tab.close();
  const paused = await visit(page, ordinary, false);
  const pausedDrawer = await openDrawer(paused.tab);
  await pausedDrawer
    .getByRole("switch", {
      name: "Bloquear anúncios em " + ordinary,
      exact: true,
    })
    .click();
  await pausedDrawer.getByText(/Bloqueio retomado/).waitFor();
  await wait(550);
  await paused.tab.close();
  console.log("Contador, filtro visual, pausa por site e retomada OK");

  const secret = await privateWindow(ctx, page, false);
  const privateStats = await waitEngine(secret);
  assert.equal(privateStats.incognito, true);
  assert.equal(privateStats.total, 0);
  const privateTest = await visit(secret, hidden, true);
  report.incognito = privateTest.status;
  assert.equal(privateTest.status.incognito, true);
  assert.equal(privateTest.status.total, ads.length);
  const privateFrame = await openDrawer(privateTest.tab);
  await privateFrame.getByText("Sessão anônima", { exact: true }).waitFor();
  await checkPageCount(privateFrame);
  await shot(privateTest.tab, "escudo-anonimo");
  assert.equal(await message(page, privateTest.id), null);
  assert.equal((await message(page)).total, pub.status.total);
  const regularData = await page.evaluate(async () =>
    JSON.stringify([
      await chrome.storage.local.get(),
      await chrome.storage.session.get(),
    ]),
  );
  assert(!regularData.includes(hidden));
  await privateTest.tab.close();
  await secret.close();
  await wait(1700);
  const next = await privateWindow(ctx, page);
  assert.equal((await waitEngine(next)).total, 0);
  await next.close();
  console.log("Contagens anônimas isoladas e descartadas OK");
  await page.bringToFront();
  if (!(await page.locator(".orla-shield").isVisible()))
    await page
      .getByRole("button", { name: "Bloqueador de anúncios", exact: true })
      .click();
  const group = page.locator(".origin-tools");
  await group.waitFor();
  for (const [action, file] of [
    ["Painel completo", "dashboard.html"],
    ["Listas", "dashboard.html#3p-filters.html"],
    ["Meus filtros", "dashboard.html#1p-filters.html"],
    ["Registro", "logger-ui.html"],
  ]) {
    const pending = ctx.waitForEvent("page");
    await group.getByRole("button", { name: action, exact: true }).click();
    const dest = await pending;
    await dest.waitForURL(engineOrigin + file + "**", { timeout: 6500 });
    await dest.waitForLoadState("domcontentloaded");
    if (file.includes("#"))
      await until(
        dest,
        (key) =>
          Array.from(document.querySelectorAll("iframe")).some(
            (x) => x.contentWindow.location.pathname === "/" + key,
          ),
        file.split("#")[1],
        { timeout: 6500 },
      );
    await dest.close();
  }
  console.log("Painel, listas, filtros e registro completos OK");
  const manager = await ctx.newPage();
  await manager.goto("chrome://extensions/");
  const items = manager.locator("extensions-item");
  await items.first().waitFor();
  report.errors = await items.evaluateAll((nodes) =>
    nodes.flatMap((el) => el.data.runtimeErrors.map((e) => e.message)),
  );
  assert.deepEqual(report.errors, []);
  await manager.close();
  // Disable only the test copy through Chromium. The fallback must return.
  await page.evaluate(
    (id) => chrome.management.setEnabled(id, false),
    engineID,
  );
  await until(page, async () =>
    (await chrome.declarativeNetRequest.getEnabledRulesets()).includes("ads"),
  );
  await group.waitFor({ state: "hidden" });
  assert.equal(await message(page), null);
  report.fallback = true;
  console.log("Restauração das listas locais OK");
}
try {
  await main();
  if (shots)
    fs.writeFileSync(
      path.join(shots, "ublock.json"),
      JSON.stringify(report, null, 2),
    );
  console.log(JSON.stringify(report));
} catch (e) {
  if (current)
    for (const p of current.ctx.pages())
      await shot(p, "falha-" + current.ctx.pages().indexOf(p)).catch(() => {});
  throw e;
} finally {
  await current?.close();
  server.close();
}
