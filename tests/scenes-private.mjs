// Separate, disposable normal and incognito contexts. No account or network.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { privateBrowser, privateWindow } from "./private-browser.mjs";
import { until } from "./until.mjs";
import { railButton } from "./pane-controls.mjs";

const { ctx, page, close } = await privateBrowser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const folder = "Pasta reservada",
  view = "Cena de revisão",
  note = "Nota da sessão reservada";
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
const open = async () => {
  const p = await privateWindow(ctx, page);
  await p.bringToFront();
  p.setDefaultTimeout(9500);
  await p.locator(".app-rail").waitFor();
  return p;
};
const width = (p, n) =>
  until(
    p,
    (n) =>
      document.querySelector(".app-rail")?.getBoundingClientRect().width === n,
    n,
  );
const local = () =>
  page.evaluate(async () =>
    JSON.stringify([
      await chrome.storage.local.get(null),
      await chrome.storage.session.get(null),
    ]),
  );
try {
  await width(page, 46);
  const p = await open();
  await click(p, "Configurações da barra");
  await click(p, "Larga · 60");
  await width(p, 60);
  await click(p, "Adicionar aplicativo");
  await click(p, "Nova pasta");
  const input = p.getByLabel("Nome da pasta", { exact: true });
  await input.fill(folder);
  await input.press("Enter");
  await p
    .getByRole("button", { name: "Pasta " + folder, exact: true })
    .waitFor();
  await click(p, "Adicionar aplicativo");
  await railButton(p, "Espaços de trabalho", "right");
  await railButton(p, "Trabalho");
  const journal = p.locator(".scene-book textarea");
  await journal.fill(note);
  await railButton(p, "Nova cena");
  await p.keyboard.insertText(view);
  await p.keyboard.press("Enter");
  await railButton(p, "Excluir cena", false);
  await railButton(p, "Cinema");
  await railButton(p, "Trabalho");
  await until(
    p,
    (n) => document.querySelector(".scene-book textarea")?.value === n,
    note,
  );
  const outside = await local();
  for (const label of [folder, note, view]) assert.ok(!outside.includes(label));
  await width(page, 46);
  assert.equal(await page.getByText(folder, { exact: true }).count(), 0);
  await p.close();
  await wait(1900);
  const fresh = await open();
  await width(fresh, 46);
  assert.equal(
    await fresh
      .getByRole("button", { name: "Pasta " + folder, exact: true })
      .count(),
    0,
  );
  await railButton(fresh, "Espaços de trabalho", "right");
  await railButton(fresh, "Trabalho");
  const empty = fresh.locator(".scene-book textarea:enabled");
  await empty.waitFor();
  assert.equal(await empty.inputValue(), "");
  const rows = await fresh.evaluate(async () => {
    const open = indexedDB.open("orla-private-workspace");
    const db = await new Promise((ok, fail) => {
      open.onsuccess = () => ok(open.result);
      open.onerror = () => fail(open.error);
    });
    const all = db.transaction("data").objectStore("data").getAll();
    const items = await new Promise((ok, fail) => {
      all.onsuccess = () => ok(all.result);
      all.onerror = () => fail(all.error);
    });
    db.close();
    return JSON.stringify(items);
  });
  for (const label of [folder, note, view]) assert.ok(!rows.includes(label));
  await fresh.close();
  console.log(
    "OK cenas, notas, pastas e largura isoladas do perfil normal e descartadas ao fechar a última janela anônima.",
  );
} finally {
  await close();
}
