import { until } from "./until.mjs";
import { browser, origin } from "./browser.mjs";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";
const requests = [];
const http = createServer((req, res) => {
  requests.push(req.headers.host + req.url);
  res.writeHead(200, {
    "Content-Type": req.url.includes("script")
      ? "text/javascript"
      : "text/html;charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(
    req.url.includes("script")
      ? "window.hasAd=true"
      : `<!doctype html><title>Orla local</title><input id="text"><article><h1>História de uma enseada</h1>${"<p>Entre montanhas e o mar, o farol de uma pequena enseada guiava os barcos ao porto. Um dia uma onda chegou e a vila mudou para sempre.</p>".repeat(30)}</article><script src="http://ads.orla.test:${http.address().port}/script.js"></script>`,
  );
});
await new Promise((r) => http.listen(0, "127.0.0.1", r));
const host = "http://127.0.0.1:" + http.address().port;
const { ctx, page: p } = await browser({
  args: ["--host-resolver-rules=MAP ads.orla.test 127.0.0.1"],
});
const out = { checks: [] };
const pass = (name) => {
  out.checks.push(name);
  console.log("OK", name);
};
const button = (name, pg = p) => pg.getByRole("button", { name, exact: true });
const click = async (name) => button(name).first().click();
const close = () => click("Fechar");
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  await p.waitForURL(origin + "index.html");
  await p.locator("main").waitFor();
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "artifacts/orla.png" });
  pass("Nova aba, worker e política");
  out.version = ctx.browser().version();
  const stat = await p.evaluate(async () => ({
    rules: await chrome.declarativeNetRequest.getEnabledRulesets(),
    cookies: await chrome.privacy.websites.thirdPartyCookiesAllowed.get({}),
    preload: await chrome.privacy.network.networkPredictionEnabled.get({}),
    commands: await chrome.commands.getAll(),
  }));
  out.policy = stat;
  assert.equal(stat.cookies.value, false);
  assert.equal(stat.preload.value, false);
  assert.deepEqual(stat.rules.sort(), [
    "ads",
    "base",
    "builtin",
    "community",
    "portuguese",
    "privacy",
    "regional",
    "servers",
    "threat",
  ]);
  pass("Cookies de terceiros e pré-carregamento desativados");
  await click("Adicionar");
  await p.getByLabel("Nome", { exact: true }).fill("Exemplo local");
  await p
    .getByLabel("Endereço", { exact: true })
    .fill(host + "/?utm_id=5&ok=1");
  await click("Salvar");
  await p.locator("a", { hasText: "Exemplo local" }).waitFor();
  assert.equal(
    await p.locator("a", { hasText: "Exemplo local" }).getAttribute("href"),
    host + "/?ok=1",
  );
  await p.reload();
  await p.locator("a", { hasText: "Exemplo local" }).waitFor();
  await button("Editar Exemplo local").click();
  await click("Remover");
  pass("Atalhos persistentes e limpeza de URL");
  await click("Personalizar");
  await p.screenshot({ path: "artifacts/opcoes.png", animations: "disabled" });
  await click("AMOLED");
  await p.locator(".theme-black").waitFor();
  await click("Claro");
  await click("Cofre e sincronização");
  const passphrase = "orla-temporario-1234";
  await p.getByLabel("Frase secreta", { exact: true }).fill(passphrase);
  await p.getByLabel("Confirmar frase").fill(passphrase);
  await click("Criar cofre");
  await p.getByLabel("Site", { exact: true }).fill("local.test");
  await p.getByLabel("Usuário", { exact: true }).fill("fakeuser");
  await p.getByLabel("Senha", { exact: true }).fill("secreto-sintetico");
  await click("Salvar senha");
  await p.getByText("fakeuser").waitFor();
  await click("Bloquear");
  const box = await p.evaluate(async () =>
    JSON.stringify(await chrome.storage.local.get("vault")),
  );
  assert(
    !box.includes("fakeuser") &&
      !box.includes("secreto-sintetico") &&
      !box.includes(passphrase),
  );
  await p
    .getByLabel("Frase secreta", { exact: true })
    .fill("outra-frase-nao-real");
  await click("Desbloquear");
  await p.locator("[role=alert]").waitFor();
  await p.getByLabel("Frase secreta", { exact: true }).fill(passphrase);
  await click("Desbloquear");
  await p.getByText("fakeuser").waitFor();
  await click("Exibir ou ocultar senha");
  await p.getByText("secreto-sintetico").waitFor();
  await close();
  pass("Criação, bloqueio, senha incorreta e recuperação de cofre");
  const web = await ctx.newPage();
  await web.goto(host + "/news?utm_source=test&gclid=33&ok=1");
  await web.waitForTimeout(200);
  assert.equal(web.url(), host + "/news?ok=1");
  assert(
    requests.some((x) => x.endsWith("/news?ok=1")) &&
      !requests.some((x) => x.includes("utm_source")),
  );
  assert(!(await web.evaluate(() => window.hasAd)));
  assert(!requests.some((x) => x.startsWith("ads.orla.test")));
  assert.equal(await web.evaluate(() => navigator.hardwareConcurrency), 4);
  pass("Filtro real antes da rede e normalização");
  await web.locator("input").fill("rascunho");
  await until(p, async () =>
    Object.entries(await chrome.storage.session.get(null)).some(
      ([k, v]) => k.startsWith("busy:") && v === true,
    ),
  );
  pass("Sinal de edição sem conteúdo do formulário");
  await p.bringToFront();
  await click("Proteção ativa");
  await click("Rigoroso");
  await until(p, async () =>
    (await chrome.declarativeNetRequest.getEnabledRulesets()).includes(
      "strict",
    ),
  );
  await click("Agressivo");
  await until(p, async () =>
    (await chrome.declarativeNetRequest.getEnabledRulesets()).includes(
      "aggressive",
    ),
  );
  await p.screenshot({
    path: "artifacts/privacidade.png",
    animations: "disabled",
  });
  await click("Padrão");
  await close();
  pass("Troca efetiva de níveis de bloqueio");
  const side = await ctx.newPage();
  await side.setViewportSize({ width: 365, height: 820 });
  await side.goto(origin + "panel.html");
  await side.locator(".tabname", { hasText: "Orla local" }).waitFor();
  await side.evaluate(() => document.fonts.ready);
  await side.waitForTimeout(400);
  await side.screenshot({ path: "artifacts/painel.png" });
  await web.bringToFront();
  await side.locator("button", { hasText: "Leitura" }).first().waitFor();
  await side.locator("button", { hasText: "Leitura" }).first().click();
  await web.waitForFunction(
    () => !!document.querySelector('div[style*="2147483647"]'),
  );
  await web.keyboard.press("Escape");
  await web.waitForFunction(
    () => !document.querySelector('div[style*="2147483647"]'),
  );
  pass("Painel com abas reais e leitor isolado");
  await p.bringToFront();
  await p.keyboard.press("Control+k");
  await p.getByLabel("Buscar comando").fill("desempenho");
  await p.keyboard.press("Enter");
  await p.getByText("Suspender abas inativas").waitFor();
  await close();
  pass("Paleta e teclado");
  for (const [width, height] of [
    [1024, 640],
    [800, 500],
    [1920, 1080],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    assert(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll(".search,.shortcuts")].every(
            (el) => el.getBoundingClientRect().bottom <= innerHeight,
          ),
      ),
    );
  }
  pass("Quatro tamanhos de tela");
  await p.goto("chrome://extensions/");
  const issues = await p.evaluate(async () => {
    const x = (
      await chrome.developerPrivate.getExtensionsInfo({ includeDisabled: true })
    ).find((x) => x.name === "Orla");
    return [
      ...x.installWarnings,
      ...x.runtimeErrors.map((e) => e.message),
      ...x.manifestErrors.map((e) => e.message),
    ];
  });
  assert.deepEqual(issues, []);
  pass("Sem avisos e erros no gerenciador de extensões");
  out.ok = true;
} catch (e) {
  console.error(
    "Na página",
    p.url(),
    (await p.locator("body").innerText()).slice(-750),
  );
  await p.screenshot({ path: ".cache/fail.png" });
  throw e;
} finally {
  fs.writeFileSync("artifacts/smoke.json", JSON.stringify(out, null, 2));
  await ctx.close();
  http.close();
}
