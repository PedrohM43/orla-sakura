import { until } from "./until.mjs";
import { railButton } from "./pane-controls.mjs";
/**
 * Xvfb-only smoke test of the native Orla rail. Run from the project root.
 * Uses the existing Playwright fixture, a fresh profile and loopback pages.
 * Does not contact, emulate or sign in to a social service.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createServer } from "node:http";

assert.equal(process.platform, "linux");
const display = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
assert(display, "Use xvfb-run");
const pid = fs.readFileSync("/tmp/.X" + display + "-lock", "utf8").trim();
assert.equal(fs.readFileSync("/proc/" + pid + "/comm", "utf8").trim(), "Xvfb");
assert(
  process.env.ORLA_ENGINE && fs.existsSync(process.env.ORLA_ENGINE),
  "Point ORLA_ENGINE at the patched chrome executable",
);
assert(
  fs.existsSync("dist/rail.html"),
  "Build the Orla extension with rail.html first",
);
const { browser, origin } = await import(
  pathToFileURL(path.resolve("tests/browser.mjs"))
);
const log = { checks: [], widths: {}, ui: "Linux Xvfb" };
const pass = (message) => {
  log.checks.push(message);
  console.log("OK", message);
};
const server = createServer((req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(
    "<!doctype html><title>Orla · site de ensaio</title><p>Conteúdo local</p>",
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const local = "http://127.0.0.1:" + server.address().port;
let ctx;
try {
  const session = await browser({
    headed: true,
    args: ["--window-size=1440,900", "--force-device-scale-factor=1"],
  });
  ctx = session.ctx;
  const p = session.page;
  await p.waitForURL(origin + "index.html");
  log.version = ctx.browser().version();
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const rail = origin + "rail.html";
  const n = () =>
    p.evaluate(
      async (url) =>
        (await chrome.runtime.getContexts({ documentUrls: [url] })).length,
      rail,
    );
  const width = (page) => page.evaluate(() => innerWidth);
  // A reduced viewport alone does not prove that the extension has
  // relinquished its own 46 px. Check both edges of the actual document.
  async function expectContent(page, left, right, label) {
    const box = await until(
      page,
      ([l, r]) => {
        const bounds = document.documentElement.getBoundingClientRect();
        return Math.abs(bounds.left - l) < 1 &&
          Math.abs(innerWidth - bounds.right - r) < 1
          ? { viewport: innerWidth, content: bounds.width, left: bounds.left }
          : null;
      },
      [left, right],
      { timeout: 12000 },
    );
    log.content ??= {};
    log.content[label] = box;
  }
  const nativeVisible = (visible) =>
    until(
      p,
      async (target) => {
        const key = "nativeRail:" + (await chrome.windows.getCurrent()).id;
        return !!(await chrome.storage.session.get(key))[key] === target;
      },
      visible,
      { timeout: 12000 },
    );
  const action = (type, side) =>
    p.evaluate(
      async (command) => {
        const owner = (await chrome.windows.getCurrent()).id;
        const result = await chrome.runtime.sendMessage({
          cmd: "orla-pane",
          owner,
          action: command,
        });
        if (!result?.state) throw Error("O painel não respondeu.");
      },
      { type, side },
    );
  async function expectWidth(page, expected, label) {
    await page.waitForFunction((w) => Math.abs(innerWidth - w) <= 1, expected, {
      timeout: 15000,
    });
    log.widths[label] = await width(page);
  }
  await p.waitForTimeout(1000);
  const base = await width(p);
  assert(base >= 900, "Increase the Xvfb screen or unset device scaling");
  log.widths.newtab = base;
  assert.equal(await n(), 0);
  pass("A primeira nova aba ainda não criou um segundo renderizador de trilho");
  const site = await ctx.newPage();
  await site.goto(local + "/first");
  await site.bringToFront();
  await expectWidth(site, base - 46, "page");
  await until(
    p,
    async (url) =>
      (await chrome.runtime.getContexts({ documentUrls: [url] })).length === 1,
    rail,
    { timeout: 18000, polling: 200 },
  );
  pass("Uma única página local do trilho, com 46 px reservados fora do site");
  await nativeVisible(true);
  await expectContent(site, 0, 0, "native");
  assert.equal(log.content.native.content, base - 46);
  pass("A extensão libera a largura dos ícones quando a barra nativa aparece");
  assert(
    await site.evaluate(
      () =>
        !document.querySelector("iframe,webview") &&
        !globalThis.chrome?.runtime?.id,
    ),
  );
  pass("O site não recebeu iframe nem identidade de extensão");
  await action("muse");
  await expectContent(site, 350, 0, "muse");
  await action("movePanel", "left");
  await expectWidth(site, base, "outside");
  await nativeVisible(false);
  await expectContent(site, 396, 0, "outside");
  await action("hide");
  await action("movePanel", "right");
  await nativeVisible(true);
  await expectWidth(site, base - 46, "afterMuse");
  await expectContent(site, 0, 0, "afterMuse");
  pass("O Muse usa uma única coluna ao alternar o lado do painel");
  await action("move", "right");
  await expectWidth(site, base, "right");
  await nativeVisible(false);
  await expectContent(site, 0, 46, "right");
  await railButton(site, "Ocultar barra do Orla");
  await expectContent(site, 0, 0, "hidden");
  await railButton(site, "Mostrar barra do Orla");
  await expectContent(site, 0, 46, "shown");
  await railButton(site, "Mover barra para a esquerda");
  await nativeVisible(true);
  await expectWidth(site, base - 46, "left");
  await expectContent(site, 0, 0, "left");
  pass("Mover, ocultar e restaurar preserva uma única faixa de ícones");
  await site.goto("chrome://version/");
  await expectWidth(site, base, "chromeUI");
  await nativeVisible(false);
  pass("Página interna recupera a área integral");
  await site.goto(local + "/second");
  await expectWidth(site, base - 46, "return");
  await nativeVisible(true);
  await expectContent(site, 0, 0, "return");
  await p.bringToFront();
  await expectWidth(p, base, "backToNewTab");
  await nativeVisible(false);
  await site.bringToFront();
  await expectWidth(site, base - 46, "tabSwitch");
  await nativeVisible(true);
  await expectContent(site, 0, 0, "tabSwitch");
  assert.equal(await n(), 1);
  pass("Navegação e mudança de aba preservam só um host por janela");
  if (process.env.ORLA_TEST_SPLIT === "1") {
    const other = await ctx.newPage();
    await other.goto(local + "/third");
    await other.bringToFront();
    await expectWidth(other, base - 46, "beforeSplit");
    const tabs = await p.evaluate(async () => {
      const t = await chrome.tabs.query({ currentWindow: true });
      return t
        .sort((a, b) => a.index - b.index)
        .map((tab) => [tab.id, tab.url]);
    });
    const homeId = await p.evaluate(
      async () => (await chrome.tabs.getCurrent()).id,
    );
    const idFor = (url) => {
      if (url === p.url()) return homeId;
      const id = tabs.find(([, href]) => href === url)?.[0];
      assert(Number.isInteger(id), JSON.stringify(tabs));
      return id;
    };
    // Both pairs use the same window, content and divider. The only change
    // should be the space reserved for the native rail on two web pages.
    const pair = async (a, b, name) => {
      await b.bringToFront();
      const splitId = await p.evaluate(
        (ids) => chrome.tabs.createSplit(ids),
        [idFor(a.url()), idFor(b.url())],
      );
      try {
        await b.waitForFunction((w) => innerWidth < 0.8 * w, base, {
          timeout: 15000,
          polling: 200,
        });
        await b.waitForTimeout(750);
        if (a !== p) {
          await nativeVisible(true);
          await expectContent(a, 0, 0, "splitLeft");
          await expectContent(b, 0, 0, "splitRight");
        } else {
          await nativeVisible(false);
        }
        const total = (await width(a)) + (await width(b));
        log.widths[name] = total;
        return total;
      } finally {
        await p.evaluate((id) => chrome.tabs.unsplit(id), splitId);
        await b.bringToFront();
        await expectWidth(b, base - 46, name + "Closed");
      }
    };
    const sites = await pair(site, other, "splitSites");
    const withHome = await pair(p, site, "splitWithHome");
    assert(Math.abs(withHome - sites - 46) <= 2, JSON.stringify(log.widths));
    assert.equal(await n(), 1);
    await other.close();
    pass("Apenas duas páginas web compartilham o trilho nativo na divisão");
  }
  await site.close();
  await p.bringToFront();
  await expectWidth(p, base, "siteClosed");
  log.ok = true;
} finally {
  await ctx?.close();
  server.close();
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync("artifacts/native-dock.json", JSON.stringify(log, null, 2));
}
