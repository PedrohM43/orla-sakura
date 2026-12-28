import { until } from "./until.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { browser, origin, ext } from "./browser.mjs";
import path from "node:path";
const { ctx, page } = await browser();
const report = { version: ctx.browser().version(), checks: [] };
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first();
const pass = (t) => {
  report.checks.push(t);
  console.log("OK", t);
};
try {
  await page.waitForURL(origin + "index.html");
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  // Synthetic rule matching only. No connection or DNS query to a listed domain.
  const data = JSON.parse(fs.readFileSync(path.join(ext, "rules/threat.json")));
  const host = data[0].condition.requestDomains[0];
  const match = (domain) =>
    page.evaluate(async (domain) => {
      const result = await chrome.declarativeNetRequest.testMatchOutcome({
        url: "https://" + domain + "/",
        type: "main_frame",
        method: "get",
      });
      return result.matchedRules.some((x) => x.rulesetId === "threat");
    }, domain);
  assert.equal(await match(host), true);
  assert.equal(await match("example.org"), false);
  await button("Proteção ativa").click();
  await page.getByRole("switch", { name: /Domínios perigosos/ }).click();
  await until(
    page,
    async () =>
      !(await chrome.declarativeNetRequest.getEnabledRulesets()).includes(
        "threat",
      ),
  );
  for (let tries = 0; tries < 24 && (await match(host)); tries++)
    await page.waitForTimeout(200);
  assert.equal(await match(host), false);
  pass("Simulação local da lista de ameaças, controle negativo e desativação");
  await button("Fechar").click();
  await button("Personalizar").click();
  await button("Cofre e sincronização").click();
  await page
    .getByLabel("Frase secreta", { exact: true })
    .fill("orla-phrase-de-test");
  await page.getByLabel("Confirmar frase").fill("orla-phrase-de-test");
  await button("Criar cofre").click();
  for (const name of ["a.example.org", "b.example.org"]) {
    await page.getByLabel("Site", { exact: true }).fill(name);
    await page.getByLabel("Usuário", { exact: true }).fill("user");
    await page.getByLabel("Senha", { exact: true }).fill("password");
    await button("Salvar senha").click();
    await page
      .getByText("https://" + name, { exact: false })
      .first()
      .waitFor();
  }
  await button("Verificar senhas neste dispositivo").click();
  await page
    .getByText("Senha comum · Repetida · Curta", { exact: true })
    .first()
    .waitFor();
  assert.equal(
    await page
      .getByText("Senha comum · Repetida · Curta", { exact: true })
      .count(),
    2,
  );
  pass("Consulta de senhas comuns e repetidas em duas entradas sintéticas");
  const other = await ctx.newPage();
  await other.bringToFront();
  await page.getByLabel("Frase secreta", { exact: true }).waitFor();
  pass("Cofre bloqueado na troca de aba");
  report.ok = true;
} catch (e) {
  console.warn("UI", (await page.locator("body").innerText()).slice(-420));
  throw e;
} finally {
  fs.writeFileSync(
    "artifacts/protection.json",
    JSON.stringify(report, null, 2),
  );
  await ctx.close();
}
