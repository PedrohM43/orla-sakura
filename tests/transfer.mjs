/** Two throwaway user data directories. No real profiles, passwords or remote requests. */
import fs from "node:fs";
import { browser, origin } from "./browser.mjs";
import assert from "node:assert/strict";
const report = { checks: [] };
const site = "https://sync-example.test/";
const username = "usuario-sintetico",
  password = "segredo-exclusivo-de-teste";
const pass = "Somente-para-este-backup-de-teste";
const btn = (p, name) => p.getByRole("button", { name, exact: true }).first();
const field = (p, name) => p.getByLabel(name, { exact: true });
async function create(p, phrase) {
  await p.waitForURL(origin + "index.html");
  await btn(p, "Personalizar").click();
  await btn(p, "Cofre e sincronização").click();
  await field(p, "Frase secreta").fill(phrase);
  await field(p, "Confirmar frase").fill(phrase);
  await btn(p, "Criar cofre").click();
  await btn(p, "Salvar senha").waitFor();
}
function check(message) {
  console.log("OK", message);
  report.checks.push(message);
}
let payload;
const source = await browser();
report.version = source.ctx.browser().version();
try {
  const p = source.page;
  await create(p, "primeiro-perfil-de-teste");
  await p.evaluate(async (site) => {
    await chrome.bookmarks.create({ title: "Marca de teste", url: site });
    await chrome.history.addUrl({ url: site + "historia" });
    await chrome.storage.local.set({
      extensionList: [{ id: "a".repeat(32), name: "Inventário sintético" }],
    });
  }, site);
  await field(p, "Site").fill(site);
  await field(p, "Usuário").fill(username);
  await field(p, "Senha").fill(password);
  await btn(p, "Salvar senha").click();
  await p.getByText(username).waitFor();
  await field(p, "Frase do arquivo").fill(pass);
  const exported = p.waitForEvent("download");
  await btn(p, "Exportar dados completos").click();
  const download = await exported;
  payload = fs.readFileSync(await download.path());
  const json = payload.toString();
  assert.equal(JSON.parse(json).context, "sync");
  assert(
    ![
      username,
      password,
      pass,
      "sync-example.test",
      "Inventário sintético",
    ].some((x) => json.includes(x)),
  );
  check("Backup baixado sem conteúdo sintético em claro");
} finally {
  await source.ctx.close();
}
const target = await browser();
try {
  const p = target.page;
  await create(p, "segundo-perfil-de-teste");
  const input = p.locator("input[type=file]");
  const choose = () =>
    input.setInputFiles({
      name: "copia.json",
      mimeType: "application/json",
      buffer: payload,
    });
  await choose();
  await field(p, "Frase do arquivo").fill("esta-frase-esta-incorreta");
  await btn(p, "Importar e mesclar").click();
  await p.getByRole("alert").waitFor();
  assert.equal(await p.getByText(username).count(), 0);
  check("A frase incorreta não restaura entradas");
  for (let i = 0; i < 2; i++) {
    if (i) await choose();
    await field(p, "Frase do arquivo").fill(pass);
    p.once("dialog", async (dialog) => {
      if (dialog.type() === "confirm" && dialog.message().startsWith("Mesclar"))
        await dialog.accept();
      else await dialog.dismiss();
    });
    await btn(p, "Importar e mesclar").click();
    await btn(p, "Importar e mesclar").waitFor({ state: "hidden" });
    await p.getByText(username).waitFor();
    assert.equal(await p.getByText(username).count(), 1);
    const status = await p.evaluate(async (site) => {
      const list = (await chrome.storage.local.get("extensionList"))
        .extensionList;
      const installed = await chrome.management.getAll();
      return {
        bookmarks: (await chrome.bookmarks.search({ url: site })).length,
        history: (await chrome.history.search({ text: "", startTime: 0 })).some(
          (x) => x.url === site + "historia",
        ),
        listed: list.some((x) => x.id === "a".repeat(32)),
        installed: installed.some((x) => x.id === "a".repeat(32)),
      };
    }, site);
    assert.deepEqual(status, {
      bookmarks: 1,
      history: true,
      listed: true,
      installed: false,
    });
  }
  await btn(p, "Exibir ou ocultar senha").click();
  await p.getByText(password, { exact: true }).waitFor();
  check(
    "Favorito, histórico e login restaurados sem duplicação e extensão sem instalação",
  );
  report.ok = true;
} finally {
  fs.writeFileSync("artifacts/transfer.json", JSON.stringify(report, null, 2));
  await target.ctx.close();
}
