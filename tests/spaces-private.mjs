import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { privateBrowser, privateWindow } from "./private-browser.mjs";
import { until } from "./until.mjs";
import { railButton } from "./pane-controls.mjs";

const { ctx, page, close } = await privateBrowser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const enter = async (p) => {
  p.setDefaultTimeout(10000);
  await p.bringToFront();
  await p.evaluate(() => (location.hash = "espacos"));
  await p.waitForSelector(
    '.os-select [aria-pressed="true"]:has-text("Pessoal")',
  );
};
const select = async (p, name) => {
  await click(p, name);
  await p.waitForSelector(
    '.os-select [aria-pressed="true"]:has-text("' + name + '")',
  );
};
const journal = (p) => p.getByLabel("Minhas notas");
const newName = "Privado 0.6";
const marker = "Rascunho da janela privada";
const ownText = "Notas normais";
const outside = () =>
  page.evaluate(async () =>
    JSON.stringify([
      await chrome.storage.local.get(null),
      await chrome.storage.session.get(null),
    ]),
  );
try {
  await enter(page);
  await select(page, "Estudos");
  await journal(page).fill(ownText);
  await until(
    page,
    async (s) =>
      JSON.stringify(await chrome.storage.local.get(null)).includes(s),
    ownText,
  );
  const secret = await privateWindow(ctx, page);
  await enter(secret);
  await select(secret, "Estudos");
  await secret.waitForSelector(".os-journal textarea:enabled");
  assert.equal(await journal(secret).inputValue(), "");
  await journal(secret).fill(marker);
  await select(secret, "Gaming");
  if (!(await secret.locator(".os-control").count()))
    await click(secret, "Abrir Orla Control");
  assert.equal(
    await secret
      .locator(".os-control .oc-readings,.os-control .oc-chart,.oc-consent")
      .count(),
    0,
  );
  await secret.getByText("Medições ocultas na sessão anônima.").waitFor();
  await click(secret, "Recolher Orla Control");
  await click(secret, "Gerenciar espaços");
  await click(secret, "Novo espaço");
  await secret.getByLabel("Nome do espaço").fill(newName);
  await click(secret, "Criar espaço");
  await secret.waitForSelector(
    '.os-select [aria-pressed="true"]:has-text("Privado 0.6")',
  );
  await select(secret, "Estudos");
  await secret.waitForSelector(".os-journal textarea:enabled");
  assert.equal(await journal(secret).inputValue(), marker);
  const state = await outside();
  assert(!state.includes(newName) && !state.includes(marker));
  assert.equal(await journal(page).inputValue(), ownText);
  const address = "https://privado.orla.test/dia";
  await ctx.route(address, (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Livro</title><textarea></textarea>",
    }),
  );
  const next = ctx.waitForEvent("page");
  await secret.evaluate(
    async (url) => chrome.tabs.create({ url, active: true }).then(() => true),
    address,
  );
  const draft = await next;
  await draft.waitForURL(address);
  await draft.locator("textarea").fill(marker);
  await railButton(draft, "Espaços de trabalho");
  await secret.locator(".os-return:enabled").waitFor();
  await select(secret, "Trabalho");
  assert(!(await outside()).includes("orla.spaceReturn:"));
  await click(secret, "Voltar à aba");
  await draft.waitForFunction(() => !document.hidden);
  assert.equal(await draft.locator("textarea").inputValue(), marker);
  await draft.close();
  await secret.locator(".os-return:disabled").waitFor();
  console.log(
    "OK Voltar à aba na sessão anônima, sem gravar a origem no perfil normal.",
  );
  await secret.close();
  await wait(1900);
  const again = await privateWindow(ctx, page);
  await enter(again);
  assert.equal(await again.getByText(newName).count(), 0);
  await select(again, "Estudos");
  await again.waitForSelector(".os-journal textarea:enabled");
  assert.equal(await journal(again).inputValue(), "");
  assert.equal(await journal(page).inputValue(), ownText);
  await again.close();
  console.log(
    "OK espaços e notas independentes, descarte ao fechar a última janela anônima e métricas ocultas.",
  );
} finally {
  await close();
}
