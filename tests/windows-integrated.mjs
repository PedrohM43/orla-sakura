// Supervised by windows-panel.py in a new, disposable Chromium instance.
import assert from "node:assert/strict";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "node:net";
import path from "node:path";
import { chromium } from "playwright-core";
import { ext, origin } from "./browser.mjs";
import { websiteInventory } from "./inventory.mjs";
import { exerciseWorkspace } from "./workspace.mjs";
import { exercisePlayer } from "./player.mjs";
import { exerciseScenes } from "./windows-scenes.mjs";
import { railButton, nativeButtons } from "./pane-controls.mjs";
import { until } from "./until.mjs";

assert.equal(process.platform, "win32");
const timer = setTimeout(() => process.exit(124), 135000);
const channel = createInterface({ input: process.stdin });
const lines = channel[Symbol.asyncIterator]();
const scenes = process.argv.includes("--scenes");
const toolbar = new Set([
  ...(scenes
    ? [
        "Espaços de trabalho",
        "Instagram",
        "WhatsApp",
        "Adicionar aplicativo",
        "Pasta Redes · 0",
        "Pasta Redes · 1",
      ]
    : []),
  "Meu espaço",
  "Orla Player",
  "Mover barra para a direita",
  "Mover barra para a esquerda",
  "Ocultar barra do Orla",
  "Mostrar barra do Orla",
  "Configurações da barra",
  "Muse",
  "Caderno",
  "Dividir páginas",
]);
nativeButtons(async (name, click) => {
  if (!toolbar.has(name)) return;
  return native(name, click);
});
async function native(name, click, drop) {
  console.log("toolbar " + JSON.stringify({ name, click, drop }));
  const reply = JSON.parse((await lines.next()).value);
  assert.ok(reply.width > 0 && reply.height > 0, name);
  return reply;
}
const address = (await lines.next()).value;
assert(
  /^ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-f0-9-]{36}$/.test(address),
);
const report = {
  ...(path.basename(ext) === "dist"
    ? { development: true }
    : websiteInventory()),
  started: new Date().toISOString(),
  crashes: 0,
  errors: [],
  checks: [],
};
const driver = await chromium.connectOverCDP(address, { timeout: 10000 });
const [ctx] = driver.contexts();
const [home] = ctx.pages();
const signal = async (name) => {
  console.log(name);
  assert.equal((await lines.next()).value, "ok");
};
const shot = async (name, page) => {
  if (page) {
    await page.mouse.move(760, 385);
    await page.evaluate(() => document.fonts.ready.then(() => true));
  }
  await wait(550);
  await signal(name);
};

// Accept a connection on loopback, keep the panel in its loading state,
// then disconnect it. This gives Win32 time to measure the real WS_CHILD
// and exercises the failed navigation UI. No TLS exception or external URL.
async function app({ reader, home, untilFrame, movingPicture }) {
  const sockets = new Set();
  let connected = false;
  const server = createServer((s) => {
    sockets.add(s);
    connected = true;
    s.on("error", () => {});
    s.on("close", () => sockets.delete(s));
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  try {
    const url = "https://127.0.0.1:" + server.address().port + "/";
    await home.evaluate(async (url) => {
      const apps = [
        { id: "custom-local", name: "Caderno", url },
        { id: "muse", name: "Muse", url: "https://muse.ai/" },
      ];
      await chrome.storage.local.set({ apps });
    }, url);
    await railButton(reader, "Caderno");
    const frame = await untilFrame(reader);
    const button = (name) => frame.getByRole("button", { name, exact: true });
    await button("Ajustar zoom de Caderno").waitFor({ timeout: 6000 });
    const limit = performance.now() + 14500;
    while (!connected && performance.now() < limit) await wait(125);
    if (!connected) {
      console.error(
        "Estado do painel:",
        await frame.locator("body").innerText(),
        await home.evaluate(
          async () => (await chrome.windows.getCurrent()).focused,
        ),
      );
      throw Error("O componente local não abriu o destino de teste.");
    }
    const handle = await frame.frameElement();
    const check = async (name) => {
      const film = await movingPicture(reader);
      const box = await handle.boundingBox();
      assert.ok(box.y >= film.y + film.h - 1);
      const { width, height } = await reader.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
      }));
      await signal(
        JSON.stringify({
          name,
          x: box.x,
          y: box.y + 56,
          w: box.width,
          h: box.height - 56,
          width,
          height,
        }),
      );
    };
    await check("app-direita");
    const original = await handle.boundingBox();
    const slim = async (on) => {
      await home.evaluate(async (slimRail) => {
        const { prefs } = await chrome.storage.local.get("prefs");
        await chrome.storage.local.set({ prefs: { ...prefs, slimRail } });
      }, on);
      const width = on ? 34 : 46;
      await until(
        reader,
        ({ node, width }) =>
          Math.abs(node.getBoundingClientRect().left - width) < 1,
        { node: handle, width },
      );
      const rail = await railButton(reader, "Caderno", false);
      assert.equal(rail.width, width);
    };
    await slim(true);
    for (const [label, name] of [
      ["Focar Página", "foco-pagina"],
      ["Focar Player", "foco-player"],
      ["Focar Caderno", "foco-app"],
    ]) {
      const old = await handle.boundingBox();
      await railButton(reader, label);
      await until(
        reader,
        ({ node, old }) => {
          const b = node.getBoundingClientRect();
          return (
            (b.width !== old.width || b.y !== old.y) &&
            Math.abs(
              b.right -
                document.querySelector("h1").getBoundingClientRect().left,
            ) < 1
          );
        },
        { node: handle, old },
      );
      await check(name);
    }
    await reader.locator("textarea").focus();
    await reader.keyboard.press("Escape");
    await until(
      reader,
      ({ node, original }) => {
        const b = node.getBoundingClientRect();
        return b.width === original.width && Math.abs(b.y - original.y) < 1;
      },
      { node: handle, original },
    );
    await slim(false);
    assert.deepEqual(await handle.boundingBox(), original);
    assert.equal(
      await reader.locator("textarea").inputValue(),
      "Página preservada",
    );
    report.checks.push(
      "Foco em página, Player e aplicativo, Esc e barra nativa de 34 px.",
    );
    await button("Abrir à esquerda dos ícones").click();
    await button("Abrir à direita dos ícones").waitFor();
    await check("app-esquerda");
    await button("Abrir à direita dos ícones").click();
    await railButton(reader, "Mover barra para a direita");
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left === 0,
    );
    await check("barra-direita");
    await button("Abrir à esquerda dos ícones").click();
    await button("Abrir à direita dos ícones").waitFor();
    await check("barra-direita-invertida");
    await button("Sobreposição · Mudar para lado a lado")
      .count()
      .then((n) => assert.equal(n, 0));
    await button("Lado a lado · Mudar para sobreposição").click();
    await until(
      reader,
      () =>
        document.querySelector("h1").getBoundingClientRect().right ===
        innerWidth - 46,
    );
    await check("sobreposto");
    await button("Sobreposição · Mudar para lado a lado").click();
    await button("Lado a lado · Mudar para sobreposição").waitFor();
    await button("Abrir à direita dos ícones").click();
    await button("Abrir à esquerda dos ícones").waitFor();
    await railButton(reader, "Mover barra para a esquerda");
    // The native button posts a command. Wait until the page actually
    // reserves the left panel before clicking its moving zoom control.
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left > 300,
    );
    assert.equal(Math.round((await handle.boundingBox()).x), 46);
    await button("Ajustar zoom de Caderno").click();
    await button("Aumentar zoom").click();
    await frame.getByText("95%", { exact: true }).waitFor({ timeout: 5000 });
    await button("Diminuir zoom").click();
    await frame.getByText("85%", { exact: true }).waitFor({ timeout: 5000 });
    await button("Voltar aos controles").click();
    assert.equal(ctx.pages().length, 3);
    server.close();
    for (const s of sockets) s.destroy();
    await frame.getByText(/O site não carregou/).waitFor({ timeout: 12000 });
    await button("Recolher aplicativo").click();
    await signal("recolhido");
    await home.evaluate(() => chrome.storage.local.remove("apps"));
    report.native = {
      webview: true,
      loopback: true,
      zoom: true,
      navigationError: true,
    };
    await movingPicture(reader);
  } finally {
    if (server.listening) server.close();
    for (const s of sockets) s.destroy();
  }
}
async function navigationMenu() {
  const route = /^https:\/\/(estacao|caminho)\.orla\.test\//;
  const original = await railButton(home, "Meu espaço", false);
  await ctx.route(route, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<!doctype html><title>Estação</title><a href="https://caminho.orla.test/volta">Ir</a>',
    }),
  );
  const page = await ctx.newPage();
  const check = async (visible) => {
    const slot = await railButton(visible, "Meu espaço", false);
    assert.equal(
      slot.toolbar,
      original.toolbar,
      "the original menu must stay on top",
    );
    assert.equal(slot.x, original.x);
  };
  try {
    await page.goto("https://estacao.orla.test/");
    await check(page);
    await page.getByText("Ir").click();
    await page.waitForURL("https://caminho.orla.test/volta");
    await check(page);
    await page.reload();
    await check(page);
    await home.bringToFront();
    await check(home);
    await page.bringToFront();
    await check(page);
  } finally {
    await page.close();
    await ctx.unroute(route);
    await home.bringToFront();
  }
  await check(home);
  report.menu = { sameControl: true, abovePage: true, steps: 6 };
}
try {
  assert.equal(ctx.pages().length, 1);
  await home.waitForURL(origin + "index.html");
  ctx.on("page", (p) => {
    p.on("crash", () => report.crashes++);
    p.on("pageerror", (e) => report.errors.push(e.message));
  });
  await signal("ready");
  if (scenes) {
    report.scenes = await exerciseScenes({ ctx, home, native, shot, signal });
  } else {
    await navigationMenu();
    await exercisePlayer(ctx, home, {
      progress: (text) => report.checks.push(text),
      floating: (page) => shot("flutuante", page),
      muse: (page) => shot("muse", page),
      app,
      sakura: (page) => shot("sakura", page),
    });
    assert.equal(ctx.pages().length, 3);
    for (const p of ctx.pages()) if (p !== home) await p.close();
    await home.bringToFront();
    report.workspace = await exerciseWorkspace(ctx, home, (name) => shot(name));
  }
  assert.deepEqual(report.errors, []);
  assert.equal(report.crashes, 0);
  report.finished = new Date().toISOString();
  report.ok = true;
  console.log(JSON.stringify(report));
} finally {
  channel.close();
  await driver.close();
  clearTimeout(timer);
}
