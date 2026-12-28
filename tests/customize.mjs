import { until } from "./until.mjs";
import { browser, origin } from "./browser.mjs";
import fs from "node:fs";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const server = createServer((req, res) => {
  res.setHeader("Content-Type", "text/html; charset=UTF-8");
  res.end(
    "<!doctype html><title>Painel local " +
      (req.url === "/first" ? "1" : "2") +
      "</title><body style='height:4200px'><h1>Leitura</h1>",
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const { ctx, page: p } = await browser({
  headed: process.env.ORLA_TEST_XVFB === "1",
  // Compact home screens intentionally hide the shortcut hint. Exercise
  // the visible hint at desktop size and compact layouts separately below.
  args: ["--window-size=1340,860"],
});
const report = { version: ctx.browser().version(), checks: [] };
const pass = (text) => {
  report.checks.push(text);
  console.log("OK", text);
};
const btn = (name, on = p) =>
  on.getByRole("button", { name, exact: true }).first();
try {
  await p.waitForURL(origin + "index.html");
  await until(
    p,
    async () => !!(await chrome.storage.session.get("started")).started,
  );
  await btn("Personalizar").click();
  await btn("Atalhos, gestos e CSS").click();
  const css = p.getByLabel("Variáveis CSS", { exact: true });
  await css.fill("--tile-gap: url(https://invalid.test);");
  await btn("Aplicar CSS").click();
  await p.getByText(/Use somente as propriedades/).waitFor();
  assert.equal(
    await p.evaluate(
      async () => (await chrome.storage.local.get("prefs")).prefs?.css || "",
    ),
    "",
  );
  await css.fill(
    "--panel-width: 458px;\n--tile-gap: 21px;\n--search-width: 704px;\n--text-size: 15px;",
  );
  await btn("Aplicar CSS").click();
  // The default Chromium window in Xvfb can put the home canvas below
  // 800px. An explicit safe variable takes precedence over compact defaults.
  await p.waitForFunction(() => {
    const links = document.querySelector(".shortcuts");
    return (
      document.querySelector("dialog")?.offsetWidth === 458 &&
      links &&
      getComputedStyle(links).gap === "21px"
    );
  });
  assert.equal(
    await p.locator(".shortcuts").evaluate((el) => getComputedStyle(el).gap),
    "21px",
  );
  await p.screenshot({
    path: "artifacts/controls.png",
    animations: "disabled",
  });
  pass("Estilos limitados aplicados e URL rejeitada");
  const sample = await ctx.newPage();
  await sample.goto(origin + "index.html");
  await sample.locator(".shortcuts").waitFor();
  report.layouts = [];
  for (const [width, height] of [
    [390, 844],
    [800, 500],
    [1440, 900],
  ]) {
    await sample.setViewportSize({ width, height });
    const layout = await sample.evaluate(() => {
      const links = document.querySelector(".shortcuts");
      const { top, left, right, bottom } = links.getBoundingClientRect();
      return {
        width: innerWidth,
        height: innerHeight,
        gap: getComputedStyle(links).gap,
        visible:
          left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight,
      };
    });
    report.layouts.push(layout);
    assert.deepEqual(layout, { width, height, gap: "21px", visible: true });
  }
  await sample.close();
  await p.bringToFront();
  pass("Espaçamento personalizado preservado em três larguras de janela");
  await p.locator('[data-record="commands"]').click();
  await p.keyboard.press("Alt+Shift+U");
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("prefs")).prefs?.keys?.commands ===
      "Alt+Shift+U",
  );
  await p.getByRole("switch", { name: /Arrastar com o botão direito/ }).click();
  await p.getByLabel("↑ Para cima").selectOption("bottom");
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("prefs")).prefs?.motions?.up ===
        "bottom" &&
      (await chrome.scripting.getRegisteredContentScripts()).some(
        (s) => s.id === "gestures",
      ),
  );
  await btn("Fechar").click();
  // The native tab strip and active side panels can change the content
  // width independently of --window-size. Check the desktop hint in an
  // explicit viewport, without disabling the compact layout rule.
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.reload();
  await p.locator(".home-canvas").waitFor();
  report.shortcutCanvasWidth = await p
    .locator(".home-canvas")
    .evaluate((el) => el.clientWidth);
  assert(report.shortcutCanvasWidth > 800);
  await p.locator("kbd", { hasText: "Alt Shift U" }).waitFor();
  await p.keyboard.press("Control+k");
  assert.equal(await p.locator("dialog[open]").count(), 0);
  await p.keyboard.press("Alt+Shift+U");
  await p.getByLabel("Buscar comando").waitFor();
  await btn("Fechar").click();
  pass("Atalho remapeado e persistente na nova aba");
  const side = await ctx.newPage();
  await side.goto(origin + "panel.html");
  const first = await ctx.newPage();
  await first.goto(base + "/first");
  await first.bringToFront();
  await first.mouse.move(260, 450);
  await first.mouse.down({ button: "right" });
  await first.mouse.move(260, 270, { steps: 8 });
  await first.mouse.up({ button: "right" });
  await first.waitForFunction(() => scrollY > 2000, null, { timeout: 8000 });
  pass(
    "Gesto físico simulado com movimento para cima remapeado para o fim da página",
  );
  await btn("Fixar link", side).click();
  await side.getByText("Desafixar link", { exact: true }).waitFor();
  const erased = "https://remocao-orla.test/revisao";
  await side.evaluate((url) => chrome.history.addUrl({ url }), erased);
  await side
    .locator(".toolbar")
    .getByRole("button", { name: "Histórico", exact: true })
    .click();
  const entry = side
    .locator(".tabname")
    .filter({ hasText: "remocao-orla.test" });
  await entry.first().waitFor({ timeout: 8000 });
  await side.evaluate((url) => chrome.history.deleteUrl({ url }), erased);
  await entry.first().waitFor({ state: "detached", timeout: 8000 });
  pass("Apagar uma visita atualiza o painel de histórico aberto");
  await btn("Favoritos", side).click();
  await side.evaluate(() => {
    window.origSearch = chrome.history.search;
    chrome.history.search = () =>
      new Promise((resolve) => {
        window.deliver = resolve;
      });
  });
  await side
    .locator(".toolbar")
    .getByRole("button", { name: "Histórico", exact: true })
    .click();
  await until(side, () => !!window.deliver);
  await btn("Fixados", side).click();
  await side
    .locator(".tabname")
    .filter({ hasText: "Painel local 1" })
    .first()
    .waitFor({ timeout: 8000 });
  await side.evaluate(async () => {
    chrome.history.search = window.origSearch;
    window.deliver([
      { url: "https://antigo.orla.test/", title: "Resultado ultrapassado" },
    ]);
    await new Promise((resolve) => setTimeout(resolve, 120));
  });
  assert.equal(await side.getByText("Resultado ultrapassado").count(), 0);
  assert.equal(
    await side
      .locator(".tabname")
      .filter({ hasText: "Painel local 1" })
      .count(),
    1,
  );
  pass("Uma consulta atrasada do histórico não reaparece na seção de fixados");
  const middle = await ctx.newPage();
  await middle.goto("about:blank");
  const second = await ctx.newPage();
  await second.goto(base + "/second");
  await second.bringToFront();
  await until(side, async () =>
    (
      await chrome.tabs.query({ active: true, currentWindow: true })
    )[0]?.url?.endsWith("/second"),
  );
  const openPin = () => side.getByTitle("Abrir fixado ao lado").click();
  const order = () =>
    side.evaluate(async () =>
      (await chrome.tabs.query({ currentWindow: true })).map((t) => t.id),
    );
  const original = await order();
  const originalId = await side.evaluate(
    async (base) =>
      (await chrome.tabs.query({ currentWindow: true })).find(
        (t) => t.url === base + "/first",
      ).id,
    base,
  );
  const winIds = () =>
    side.evaluate(async () =>
      (await chrome.windows.getAll()).map((w) => w.id).sort(),
    );
  const originalWindows = await winIds();
  await openPin();
  const pair = await until(
    side,
    async (base) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const first = tabs.find((t) => t.url === base + "/first");
      const second = tabs.find((t) => t.url === base + "/second");
      return first?.splitViewId >= 0 &&
        second?.splitViewId === first.splitViewId
        ? [first.id, second.id]
        : false;
    },
    base,
    { timeout: 7000 },
  );
  assert.equal(pair[0], originalId);
  assert.deepEqual(await winIds(), originalWindows);
  assert.deepEqual(
    (await order()).filter((t) => t !== originalId),
    original.filter((t) => t !== originalId),
  );
  assert.deepEqual((await order()).sort(), [...original].sort());
  pass(
    "Dividir o link fixado usa as abas existentes, preserva a ordem das demais e não cria janela",
  );
  await btn("Desfazer divisão", side).click();
  await until(
    side,
    async () =>
      (await chrome.tabs.query({ currentWindow: true })).every(
        (t) => (t.splitViewId ?? -1) < 0,
      ),
    null,
    { timeout: 6000 },
  );
  await first.close();
  await btn("Fixados", side).click();
  await second.bringToFront();
  const before = await order();
  const rejected = await side.evaluate(
    async (base) =>
      chrome.runtime.sendMessage({
        cmd: "orla-pane",
        owner: (await chrome.windows.getCurrent()).id,
        action: {
          type: "pin",
          url: "https://nao-fixado.orla.test/",
          split: false,
        },
      }),
    base,
  );
  assert(rejected.error);
  assert.deepEqual(await order(), before);
  pass("Um link ausente na lista não abre aba provisória nem painel");
  await openPin();
  await side
    .getByText("Abra o link em outra aba do mesmo grupo para dividir.", {
      exact: true,
    })
    .waitFor({ timeout: 3500 });
  assert.deepEqual(await order(), before);
  assert.deepEqual(await winIds(), originalWindows);
  pass("O link fechado pede outra aba aberta e preserva a janela");
  report.ok = true;
} finally {
  await ctx.close();
  server.close();
  fs.writeFileSync("artifacts/customize.json", JSON.stringify(report, null, 2));
}
