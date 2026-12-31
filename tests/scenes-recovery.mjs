// Real rail operations with an offline native panel in a disposable profile.
import assert from "node:assert/strict";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const { ctx, home, snapshot, log, close } = await localPanel();
const key = "orla.views.v1:personal";
const click = (name) => railButton(home, name);
const shortcut = (name) =>
  home.locator(".app-rail").getByRole("button", { name, exact: true });
const button = (name) => home.getByRole("button", { name, exact: true });
const active = (name) =>
  until(
    home,
    async (name) => {
      const k = "drawer:" + (await chrome.windows.getCurrent()).id;
      const ws = (await chrome.storage.session.get(k))[k];
      return ws?.sceneRun?.active === name && ws;
    },
    name,
    { timeout: 8000 },
  );
const saved = () =>
  home.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
const lastScene = async () => {
  await click("Cinema");
  await active("cinema");
  // The extension worker commits the selection before the renderer updates
  // the select and its tab order. Wait for the built-in scene controls.
  await railButton(home, "Restaurar cena original", false);
  await home.keyboard.press("Tab");
  await home.keyboard.press("End");
};
try {
  ctx.setDefaultTimeout(8500);
  const before = await snapshot();
  await shortcut("Adicionar aplicativo").click();
  await home.getByLabel("Nome do app", { exact: true }).fill("Meu app");
  await home
    .getByLabel("Endereço HTTPS", { exact: true })
    .fill("https://app.orla.test/");
  await button("Adicionar à barra").click();
  await shortcut("Meu app").click();
  await railButton(home, "Espaços de trabalho", "right");
  await click("Inverter lados");
  await click("Nova cena");
  await home.keyboard.insertText("Meu painel");
  await home.keyboard.press("Enter");
  await railButton(home, "Excluir cena", false);
  const item = (await saved()).at(-1);
  assert.equal(item.name, "Meu painel");
  assert.equal(item.side, "right");
  assert.match(item.app, /^custom-/);
  await click("Sair das Cenas e restaurar divisão");
  await shortcut("Adicionar aplicativo").click();
  await home.getByTitle("Retirar Meu app").click();
  await button("Retirar ícone").click();
  await shortcut("Meu app").waitFor({ state: "detached" });
  await button("Recolher painel").click();
  await railButton(home, "Espaços de trabalho", "right");
  const shown = async () => (await log()).filter((e) => e.op === "show");
  const seen = await shown();
  await lastScene();
  const restored = await active(item.id);
  await home
    .getByText("O app salvo saiu da barra.", { exact: false })
    .waitFor();
  assert.equal(restored.side, "right");
  assert.equal(restored.drawer, null);
  assert.equal(restored.app, undefined);
  assert.deepEqual((await saved()).at(-1), item);
  assert.deepEqual(await shown(), seen, "Não abra outro app por conta própria");
  await shortcut("Discord").click();
  await click("Salvar cena");
  await until(
    home,
    async (k) =>
      (await chrome.storage.local.get(k))[k]?.at(-1)?.app === "discord",
    key,
    { timeout: 8000 },
  );
  await railButton(home, "Cena salva", false);
  await lastScene();
  assert.equal((await active(item.id)).app, "discord");
  await click("Excluir cena");
  await home.keyboard.press("Shift+Tab");
  await home.keyboard.press("Enter");
  await until(
    home,
    async (k) => (await chrome.storage.local.get(k))[k].length === 3,
    key,
    { timeout: 8000 },
  );
  await click("Sair das Cenas e restaurar divisão");
  assert.deepEqual(await snapshot(), before);
  console.log(
    "OK cena com atalho removido, aviso, nenhuma substituição automática, novo app e exclusão.",
  );
} finally {
  await close();
}
