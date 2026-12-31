// Only run through windows-panel.py on its private Windows desktop.
import assert from "node:assert/strict";
import path from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "node:net";
import { chromium } from "playwright-core";
import { ext, origin } from "./browser.mjs";
import { websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";

const timer = setTimeout(() => process.exit(124), 90000);
const channel = createInterface({ input: process.stdin }),
  lines = channel[Symbol.asyncIterator]();
const address = (await lines.next()).value;
assert(
  /^ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[a-f0-9-]{36}$/.test(address),
);
const driver = await chromium.connectOverCDP(address, { timeout: 10000 });
const [ctx] = driver.contexts(),
  [home] = ctx.pages();
const command = async (line) => {
  console.log(line);
  const response = (await lines.next()).value;
  assert.ok(response);
  return JSON.parse(response);
};
const connections = new Set();
const server = createServer((s) => {
  connections.add(s);
  s.on("error", () => {});
  s.on("close", () => connections.delete(s));
});
try {
  await home.waitForURL(origin + "index.html");
  console.log("ready");
  assert.equal((await lines.next()).value, "ok");
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  await home.evaluate(
    async (url) =>
      chrome.storage.local.set({
        apps: [{ id: "custom-keyboard", name: "Caderno", url }],
      }),
    "https://127.0.0.1:" + server.address().port + "/",
  );
  await ctx.route(/^https?:/, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><meta charset=utf-8><style>input,textarea,section{display:block; padding:12px; border:1px solid #789; margin:25px; width:60%}</style><input><textarea></textarea><section contenteditable="true"></section>',
    }),
  );
  const main = await ctx.newPage();
  await main.goto("https://leitura.orla.test/");
  await main.bringToFront();
  await wait(450);
  await command("toolbar " + JSON.stringify({ name: "Caderno", click: true }));
  for (let i = 0; i < 150 && !connections.size; i++) await wait(100);
  assert.ok(connections.size > 0, "WebView2 não abriu o destino local");
  await wait(450);
  const inputs = ["input", "textarea", "section"];
  for (const selector of inputs) {
    await command("keyboard assign");
    const field = main.locator(selector);
    await field.click({ timeout: 6000 });
    await command("keyboard type");
    await until(
      main,
      (s) => {
        const n = document.querySelector(s);
        return (
          document.activeElement === n &&
          (n.value ?? n.innerText).toLowerCase() === "q"
        );
      },
      selector,
      { timeout: 5000 },
    );
  }
  // WebView2 runs with non-loopback domains disabled on this desktop.
  // Verify the complete panel -> player -> footer path with the native toolbar.
  const surface = async (selector) => {
    for (let i = 0; i < 125; i++) {
      const frames = main
        .frames()
        .filter((f) => f.url().startsWith(origin + "surface.html"));
      for (const f of frames)
        if (
          await f
            .locator(selector)
            .isVisible()
            .catch(() => false)
        )
          return f;
      await wait(70);
    }
    throw Error("Conteúdo ausente no painel nativo " + selector);
  };
  const button = async (frame, name) =>
    frame.getByRole("button", { name, exact: true }).click({ timeout: 7000 });
  await command(
    "toolbar " + JSON.stringify({ name: "Orla Music", click: true }),
  );
  const chooser = await surface(".song-services");
  await chooser
    .locator(".song-services button")
    .filter({ hasText: "Spotify" })
    .first()
    .click({ timeout: 7000 });
  const site = await surface('[aria-label="Voltar ao Player"]');
  for (const name of [
    "Voltar no aplicativo",
    "Avançar no aplicativo",
    "Início do aplicativo",
    "Recarregar aplicativo",
  ])
    assert.ok(
      await site.getByRole("button", { name, exact: true }).isVisible(),
    );
  await button(site, "Voltar ao Player");
  await button(await surface(".song-player .song-browse"), "Navegar");
  await button(
    await surface('[aria-label="Voltar ao Player"]'),
    "Voltar ao Player",
  );
  await button(await surface(".song-player .song-stop"), "Rodapé");
  await button(await surface(".song-footer"), "Ocultar");
  await command(
    "toolbar " + JSON.stringify({ name: "Orla Music", click: true }),
  );
  await button(await surface(".song-quick"), "No Player");
  await button(
    await surface(".song-player .song-stop"),
    "Pausar e desconectar",
  );
  assert.equal(
    ctx.pages().length,
    2,
    "Nenhuma nova aba para o serviço do painel",
  );
  console.log(
    JSON.stringify({
      ...(path.basename(ext) === "dist"
        ? { development: true }
        : websiteInventory()),
      ok: true,
      inputs,
      nativeWindowsFocus: true,
      appOpen: true,
      nativeMusic: true,
    }),
  );
} finally {
  for (const s of connections) s.destroy();
  server.close();
  await driver.close();
  channel.close();
  clearTimeout(timer);
}
