// Only synthetic sites and a disposable profile. Verify saved tab reuse
// both across space changes and after a complete browser restart.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { browser, origin } from "./browser.mjs";
import { until } from "./until.mjs";
const base = fs.realpathSync(os.tmpdir());
const root = fs.mkdtempSync(path.join(base, "orla-space-restart-"));
const links = [
  "https://estudo.orla.test/curso",
  "https://tarefas.orla.test/projeto",
];
const ignored = "https://entrada.orla.test/?transitorio=1";
try {
  for (const restart of [false, true]) {
    const { ctx, page } = await browser({
      root,
      args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
    });
    try {
      page.setDefaultTimeout(9000);
      await ctx.route("https://*.orla.test/**", (r) =>
        r.fulfill({
          contentType: "text/html",
          body: "<!doctype html><title>Espaços de teste</title>Teste",
        }),
      );
      const button = (text) =>
        page.getByRole("button", { name: text, exact: true }).first();
      const click = (text) => button(text).click();
      const count = async () =>
        page.evaluate(
          async () => (await chrome.tabs.query({ currentWindow: true })).length,
        );
      const loaded = () =>
        until(
          page,
          async (links) => {
            const all = await chrome.tabs.query({ currentWindow: true });
            return links.every(
              (url) => all.filter((t) => t.url === url).length === 1,
            );
          },
          links,
        );
      await page.waitForURL(origin + "index.html");
      await click("Espaços de trabalho");
      await page.waitForSelector(".os-shell");
      if (!restart) {
        await click("Trabalho");
        await page.waitForSelector(".os-task, [aria-label='Nova tarefa']");
        await page.evaluate(
          async (urls) => {
            for (const url of urls)
              await chrome.tabs.create({ active: false, url });
          },
          [...links, ignored],
        );
        await loaded();
        await click("Gerenciar espaços");
        await click("Abas do espaço");
        for (const url of links) await click("Guardar " + url.slice(8));
        const modal = page.locator("dialog.os-modal");
        assert(!(await modal.innerText()).includes("entrada.orla.test"));
        const toggle = modal.getByRole("switch");
        assert.equal(await toggle.getAttribute("aria-checked"), "false");
        await click("Retomar abas");
        await modal
          .getByText("As abas já estão abertas nesta janela.")
          .waitFor();
        assert.equal(await count(), 4);
        await toggle.click();
        await page.waitForSelector('.os-modal [aria-checked="true"]');
        await click("Concluir");
        await click("Gaming");
        await page.waitForSelector(".os-stage-3 .os-live");
        assert.equal(await count(), 4);
        for (const other of ctx.pages())
          if (other !== page) await other.close();
        await click("Trabalho");
        await loaded();
      } else {
        await page.waitForSelector(
          '.os-select [aria-pressed="true"]:has-text("Trabalho")',
        );
        await loaded();
      }
      assert.equal(await count(), 3);
      const pair = await page.evaluate(async () =>
        (await chrome.tabs.query({ currentWindow: true }))
          .filter((t) => t.url?.startsWith("https:"))
          .map((t) => t.groupId),
      );
      assert.equal(pair.length, 2);
      assert(pair[0] >= 0 && pair[0] === pair[1]);
      await click("Gerenciar espaços");
      await click("Abas do espaço");
      await click("Retomar abas");
      await page.getByText("As abas já estão abertas nesta janela.").waitFor();
      assert.equal(await count(), 3);
      if (restart) {
        for (const url of links) await click("Esquecer " + url.slice(8));
        await page
          .locator("dialog.os-modal")
          .getByText("Escolha uma aba abaixo", { exact: false })
          .waitFor();
        assert.equal(await count(), 3);
        assert(
          !JSON.stringify(
            await page.evaluate(() =>
              chrome.storage.local.get("orla.spaces.v1"),
            ),
          ).includes("estudo.orla.test"),
        );
      }
      console.log(
        "OK",
        restart
          ? "Reinício do perfil, remoção sem fechar abas"
          : "Seleção explícita, troca e restauração em grupo sem duplicatas",
      );
    } finally {
      await ctx.close();
    }
  }
} finally {
  if (
    path.dirname(fs.realpathSync(root)) === base &&
    path.basename(root).startsWith("orla-space-restart-") &&
    !fs.lstatSync(root).isSymbolicLink()
  )
    fs.rmSync(root, { recursive: true, maxRetries: 5, retryDelay: 350 });
}
