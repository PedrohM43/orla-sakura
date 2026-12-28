// Drive the installed UI using only a disposable profile and a loopback article.
// Run with tests/active-audit.py. Never open a service or click a send button.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { engine, ext, flags, origin } from "./browser.mjs";

const dir = process.env.ORLA_AUDIT_HOME;
assert(dir && path.basename(dir).startsWith("orla-local-session-"));
assert.deepEqual(fs.readdirSync(dir), []);
assert.equal(path.basename(ext), "extension");
assert.equal(path.dirname(ext), path.dirname(path.dirname(engine)));
const profile = path.join(dir, "profile");
const note = "As cerejeiras florescem na primavera.";
const privateField = "nao-compartilhar-teste";
const title = "Almanaque do Jardim";
const server = createServer((req, res) => {
  if (req.url !== "/artigo") {
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(
    "<!doctype html><title>" +
      title +
      "</title><article><h1>Jardim</h1>" +
      "<p>Calendário local</p><p id='nota'>" +
      note +
      "</p>" +
      "<form><textarea>" +
      privateField +
      "</textarea></form></article>",
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const checks = [];
const pass = (s) => {
  checks.push(s);
  console.log("OK", s);
};
let ctx;
try {
  fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
  fs.copyFileSync(
    "core/preferences.json",
    path.join(profile, "Default", "Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  ctx = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    headless: true,
    chromiumSandbox: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    viewport: { width: 1440, height: 860 },
    args: [
      ...flags,
      "--headless",
      "--user-data-dir=" + profile,
      "--remote-debugging-pipe",
      "--log-net-log=" + path.join(dir, "netlog.json"),
      "about:blank",
    ],
  });
  const home = ctx.pages()[0] || (await ctx.newPage());
  home.setDefaultTimeout(45000);
  const button = (name) =>
    home.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html");
  await home.waitForFunction(async () => {
    const cfg = await chrome.storage.local.get(["policyError", "prefs"]);
    const on = await chrome.declarativeNetRequest.getEnabledRulesets();
    return (
      cfg.policyError === "" &&
      (cfg.prefs?.mode ?? "standard") === "standard" &&
      ["base", "ads", "privacy", "threat"].every((id) => on.includes(id))
    );
  });
  await click("Próxima paisagem");
  await click("Paisagem anterior");
  pass("Proteções padrão e troca de paisagem");
  await click("Adicionar aplicativo");
  await home.getByLabel("Nome do app", { exact: true }).fill("Jardim");
  await home
    .getByLabel("Endereço HTTPS", { exact: true })
    .fill("https://jardim.example/");
  await click("Adicionar à barra");
  await home.getByTitle("Retirar Jardim").click();
  await click("Fechar");
  pass("Adicionar e remover um atalho sem visitar o destino");
  const article = await ctx.newPage();
  await article.goto("http://127.0.0.1:" + server.address().port + "/artigo");
  assert.equal(await article.title(), title);
  await article
    .locator("#nota")
    .evaluate((el) => getSelection().selectAllChildren(el));
  await home.bringToFront();
  if (!(await home.locator(".muse-panel").isVisible()))
    await home.locator('[data-app="muse"]').click();
  const draft = home.locator(".muse-draft");
  await home
    .getByLabel("Pergunte ao Muse")
    .fill("Quais plantas florescem na primavera?");
  await click("Revisar pergunta");
  assert.match(await draft.inputValue(), /primavera/);
  await click("Voltar");
  pass("Revisar uma pergunta sem enviar ou copiar");
  await click("Resumir esta página");
  await click(title);
  const text = await draft.inputValue();
  assert(
    text.includes(note) &&
      !text.includes(privateField) &&
      !text.includes("Calendário local"),
  );
  await click("Voltar");
  pass("Prévia local do trecho selecionado sem o formulário");
  await click("Organizar minhas abas");
  const overview = await draft.inputValue();
  assert(
    overview.includes(title) &&
      !overview.includes("127.0.0.1") &&
      !overview.includes(privateField),
  );
  await click("Voltar");
  await click("Fechar o Muse");
  await article.close();
  await home.waitForTimeout(4500);
  assert.equal(ctx.pages().length, 1);
  assert.equal(home.url(), origin + "index.html");
  pass("Prévia de títulos e encerramento sem abrir outro site");
  fs.writeFileSync(
    path.join(dir, "checks.json"),
    JSON.stringify({ version: ctx.browser().version(), checks }),
  );
} finally {
  await ctx?.close();
  server.close();
}
