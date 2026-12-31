import assert from "node:assert/strict";
import fs from "node:fs";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const { ctx, home, close, snapshot } = await localPanel();
const dir = "artifacts/cenas";
fs.mkdirSync(dir, { recursive: true });
ctx.setDefaultTimeout(8000);
const errors = [];
ctx.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
home.on("pageerror", (e) => errors.push(e.message));
const key = "orla.rail.v1:personal";
const load = () =>
  home.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const click = (name) => home.getByRole("button", { name, exact: true }).click();
const icon = (name) =>
  home.locator(".app-rail").getByRole("button", { name, exact: true });
const capture = async (name, p = home) => {
  await p.waitForTimeout(220);
  await p.screenshot({ path: dir + "/" + name + ".png" });
};
try {
  await home.setViewportSize({ width: 1380, height: 984 });
  const before = await snapshot();
  await icon("Configurações da barra").click();
  const size = home.getByRole("slider", {
    name: "Largura da barra",
    exact: true,
  });
  await size.focus();
  const width = (n) =>
    until(
      home,
      (n) =>
        document.querySelector(".app-rail")?.getBoundingClientRect().width ===
          n &&
        document.querySelector(".home-canvas")?.getBoundingClientRect().left ===
          350 + n,
      n,
      { timeout: 5000 },
    );
  await size.press("Home");
  await width(32);
  await size.press("End");
  await width(72);
  await size.press("ArrowLeft");
  await width(71);
  await click("Padrão · 46");
  await width(46);
  await size.press("ArrowLeft");
  await width(45);
  await capture("largura");
  await icon("Configurações da barra").click();
  await icon("Instagram").dragTo(icon("WhatsApp"));
  await until(
    home,
    async (key) =>
      (await chrome.storage.local.get(key))[key]?.order?.[0] === "instagram",
    key,
    { timeout: 5000 },
  );
  await icon("Adicionar aplicativo").click();
  await click("Nova pasta");
  const input = home.getByRole("textbox", { name: "Nome da pasta" });
  await input.fill("Conversas");
  await input.press("Enter");
  const f = icon("Pasta Conversas");
  await f.waitFor();
  await icon("WhatsApp").dragTo(f);
  await until(
    home,
    async (k) =>
      (await chrome.storage.local.get(k))[k].folders[0].items.includes(
        "whatsapp",
      ),
    key,
    { timeout: 5000 },
  );
  await home
    .getByRole("combobox", { name: "Pasta de Instagram" })
    .selectOption({ label: "Conversas" });
  await until(
    home,
    async (k) =>
      (await chrome.storage.local.get(k))[k].folders[0].items.length === 2,
    key,
    { timeout: 5000 },
  );
  await home.getByTitle("Subir Instagram", { exact: true }).click();
  await until(
    home,
    async (k) =>
      (await chrome.storage.local.get(k))[k].folders[0].items[0] ===
      "instagram",
    key,
    { timeout: 5000 },
  );
  await home.getByTitle("Renomear Conversas").click();
  await input.fill("Redes sociais");
  await input.press("Enter");
  const redes = icon("Pasta Redes sociais");
  await redes.waitFor();
  await capture("pastas");
  await redes.click();
  await icon("Instagram").waitFor({ state: "hidden" });
  assert.equal(await icon("WhatsApp").count(), 0);
  await redes.click();
  await icon("WhatsApp").waitFor();
  await icon("Adicionar aplicativo").click();
  assert.deepEqual(await snapshot(), before);
  await home.reload();
  await icon("Pasta Redes sociais").waitFor();
  assert.equal((await load()).folders[0].name, "Redes sociais");
  console.log(
    "OK largura livre, teclado, arrastar na barra, agrupar, renomear e reabrir.",
  );
  await ctx.route(/^https?:/, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><style>body{margin:0}</style><main>Artigo local</main>",
    }),
  );
  const site = await ctx.newPage();
  await site.setViewportSize({ width: 1360, height: 1050 });
  await site.goto("https://artigo.orla.test/");
  await until(
    site,
    () => document.querySelector("main").getBoundingClientRect().left === 45,
  );
  const a = await railButton(site, "Instagram", false);
  const b = await railButton(site, "WhatsApp", false);
  assert.ok(a.y < b.y);
  await site.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await site.mouse.down();
  await site.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await site.mouse.up();
  await until(
    home,
    async (k) =>
      (await chrome.storage.local.get(k))[k].folders[0].items[0] === "whatsapp",
    key,
    { timeout: 5000 },
  );
  await railButton(site, "Pasta Redes sociais");
  await railButton(site, "Mover barra para a direita");
  await until(
    site,
    () =>
      document.querySelector("main").getBoundingClientRect().right ===
      innerWidth - 45,
  );
  await home.bringToFront();
  await icon("Adicionar aplicativo").click();
  await home.getByTitle("Desfazer pasta Redes sociais").click();
  await icon("WhatsApp").waitFor();
  const plan = await load();
  assert.deepEqual(plan.folders, []);
  assert.deepEqual(plan.order.slice(0, 2), ["whatsapp", "instagram"]);
  assert.deepEqual(errors, []);
  console.log(
    "OK arrastar no site, aplicar à direita e desfazer pasta sem perder atalhos.",
  );
} catch (e) {
  console.error(errors, await load().catch(() => null));
  await capture("erro-barra").catch(() => {});
  throw e;
} finally {
  await close();
}
