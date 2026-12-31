import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";
const parent = fs.realpathSync(os.tmpdir());
const root = fs.mkdtempSync(path.join(parent, "orla-080-persist-"));
try {
  for (let i = 0; i < 2; i++) {
    const { ctx, home, close } = await localPanel({ root });
    home.setDefaultTimeout(9000);
    try {
      const button = (name) =>
        home.getByRole("button", { name, exact: true }).first();
      const click = (name) =>
        railButton(
          home,
          name,
          true,
          9000,
          name === "Trabalho" ? "pick" : undefined,
        );
      const wait = async (n) =>
        until(
          home,
          (n) =>
            document.querySelector(".app-rail")?.getBoundingClientRect()
              .width === n,
          n,
          { timeout: 8000 },
        );
      const getScene = async () =>
        home.evaluate(async () => {
          const id = (await chrome.windows.getCurrent()).id;
          const key = "drawer:" + id;
          return (await chrome.storage.session.get(key))[key]?.sceneRun;
        });
      await wait(i ? 60 : 46);
      assert.equal(await getScene(), undefined);
      if (!i) {
        await click("Configurações da barra");
        await button("Larga · 60").click();
        await wait(60);
        await click("Adicionar aplicativo");
        await button("Nova pasta").click();
        const f = home.getByLabel("Nome da pasta", { exact: true });
        await f.fill("Projetos");
        await f.press("Enter");
        await button("Pasta Projetos").waitFor();
        await click("Adicionar aplicativo");
        await railButton(home, "Espaços de trabalho", "right");
        await click("Trabalho");
        await home
          .locator(".scene-book textarea:enabled")
          .fill("Estação central");
        await click("Inverter lados");
        await click("Salvar cena");
        await click("Nova cena");
        await home.keyboard.insertText("Minhas pesquisas");
        await home.keyboard.press("Enter");
        await railButton(home, "Excluir cena", false);
        await click("Sair das Cenas e restaurar divisão");
        await click("Espaços de trabalho");
        await home.locator(".os-topbar").waitFor();
        const choose = async (label) => {
          await home
            .locator(".os-select")
            .getByRole("button", { name: label, exact: true })
            .click();
          await until(home, (n) => document.title === n + " · Orla", label, {
            timeout: 7000,
          });
        };
        await choose("Gaming");
        await button("Pasta Projetos").waitFor({ state: "detached" });
        await railButton(home, "Espaços de trabalho", "right");
        await click("Trabalho");
        const gaming = home.locator(".scene-book textarea:enabled");
        await gaming.waitFor();
        assert.equal(await gaming.inputValue(), "");
        await gaming.fill("Notas do jogo");
        await click("Sair das Cenas e restaurar divisão");
        await choose("Pessoal");
        await button("Pasta Projetos").waitFor();
        console.log("OK preferências próprias de Pessoal e Gaming");
      } else {
        await button("Pasta Projetos").waitFor();
        await railButton(home, "Espaços de trabalho", "right");
        await click("Trabalho");
        const journal = home.locator(".scene-book textarea:enabled");
        await journal.waitFor();
        assert.equal(await journal.inputValue(), "Estação central");
        assert.equal((await getScene()).space, "personal");
        await until(
          home,
          () => document.querySelector(".app-rail.edge-right") !== null,
        );
        const saved = await home.evaluate(
          async () =>
            (await chrome.storage.local.get("orla.views.v1:personal"))[
              "orla.views.v1:personal"
            ],
        );
        assert.equal(saved.at(-1).name, "Minhas pesquisas");
        console.log(
          "OK dois inícios completos. Cenas, lados, notas, pastas e largura persistiram. Sessão e som não reativados.",
        );
      }
    } finally {
      await close();
    }
  }
} finally {
  const check = fs.realpathSync(root);
  if (
    path.dirname(check) === parent &&
    path.basename(check).startsWith("orla-080-persist-") &&
    !fs.lstatSync(root).isSymbolicLink()
  )
    fs.rmSync(check, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 500,
    });
}
