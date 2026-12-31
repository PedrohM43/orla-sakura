import assert from "node:assert/strict";
import { browser, origin } from "./browser.mjs";
import { setTimeout as wait } from "node:timers/promises";
const { ctx, page } = await browser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const failures = [];
page.on("pageerror", (e) => failures.push(e.message));
page.setDefaultTimeout(6500);
const find = (label) =>
  page.getByRole("button", { name: label, exact: true }).first();
const click = (label) => find(label).click();
const spaces = () => page.locator(".os-select:visible");
const choose = async (label) => {
  await spaces().getByRole("button", { name: label, exact: true }).click();
  await page.waitForFunction((n) => document.title === n + " · Orla", label);
};
const shot = async (label) => {
  await page.mouse.move(4, 4);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await wait(320);
  await page.screenshot({ path: "artifacts/espacos-" + label + ".png" });
};
const layout = async (n) => {
  assert.equal(await page.locator(".os-cell").count(), n);
};
try {
  await page.goto(origin + "index.html");
  await page.setViewportSize({ width: 1260, height: 790 });
  await click("Espaços de trabalho");
  await page.locator(".os-topbar").waitFor();
  await shot("pessoal");
  await layout(1);
  await choose("Trabalho");
  await page.getByLabel("Nova tarefa").fill("Revisar o Orla");
  await click("Adicionar tarefa");
  await page.getByRole("checkbox").first().waitFor();
  await page.getByLabel("Nova tarefa").fill("Testar a divisão");
  await click("Adicionar tarefa");
  await page.getByRole("checkbox").first().click();
  await shot("trabalho");
  await layout(3);
  await click("Duas páginas");
  await page.waitForSelector(".os-stage-2");
  await layout(2);
  const bar = await page.locator(".os-x").boundingBox();
  assert.ok(bar);
  await page.mouse.move(bar.x + 3, bar.y + 100);
  await page.mouse.down();
  await page.mouse.move(bar.x + 81, bar.y + 100, { steps: 9 });
  await page.mouse.up();
  await wait(280);
  const ratio = () =>
    page
      .locator(".os-stage")
      .evaluate((e) => parseInt(e.style.getPropertyValue("--x")));
  assert.ok((await ratio()) > 53);
  await click("Maximizar página");
  await layout(1);
  await click("Restaurar divisão");
  await layout(2);
  await choose("Estudos");
  await page
    .locator("textarea")
    .fill(
      "Luz e cor\n\n• Sombras azuladas durante o dia.\n• Reflexos quentes no entardecer.\n\nExercício\nPintar a mesma paisagem em dois horários.",
    );
  // Check the actual reading contrast after the rest of Orla's CSS is applied.
  assert.ok(
    await page
      .locator(".os-article p")
      .first()
      .evaluate((p) => {
        const luminance = (color) =>
          color
            .match(/\d+/g)
            .slice(0, 3)
            .map(Number)
            .map((v) =>
              (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
            )
            .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
        let surface = p;
        while (
          surface.parentElement &&
          getComputedStyle(surface).backgroundColor === "rgba(0, 0, 0, 0)"
        )
          surface = surface.parentElement;
        return (
          (luminance(getComputedStyle(surface).backgroundColor) + 0.05) /
            (luminance(getComputedStyle(p).color) + 0.05) >=
          4.5
        );
      }),
  );
  const captions = new Set();
  for (const [label, file] of [
    ["Entardecer", "sakura"],
    ["Luar", "luar"],
    ["Noite", "chuva-noturna"],
    ["Dia", "solar"],
  ]) {
    await click(label);
    await page.waitForSelector('.os-article img[src="' + file + '.png"]');
    await page.locator(".os-article img").evaluate((img) => img.decode());
    assert.equal(await find(label).getAttribute("aria-pressed"), "true");
    captions.add(await page.locator(".os-article [aria-live]").innerText());
  }
  assert.equal(captions.size, 4);
  await shot("estudos");
  await click("Escolher outro material");
  await page.getByLabel("Endereço HTTPS").waitFor();
  await page.keyboard.press("Escape");
  await page.waitForSelector(".os-modal[open]", { state: "hidden" });
  await choose("Gaming");
  await shot("gaming");
  await layout(3);
  assert.equal(await page.locator(".os-play").count(), 3);
  await click("Abrir Orla Control");
  await page.waitForSelector(
    '.oc-modes button:first-child[aria-checked="true"]',
  );
  await page.getByRole("switch", { name: /Modo Gaming/ }).click();
  await page.waitForSelector(
    '.oc-modes button:first-child[aria-checked="false"]',
  );
  await page.getByRole("switch", { name: /Modo Gaming/ }).click();
  await page.waitForSelector(
    '.oc-modes button:first-child[aria-checked="true"]',
  );
  await click("Quatro páginas");
  await page.waitForSelector(".os-stage-4");
  await layout(4);
  await click("Trocar de posição");
  await page.locator('[data-cell="1"] .os-dropzone').click();
  await page.waitForSelector('.os-cell:first-child[data-cell="1"]');
  await click("Gerenciar espaços");
  await click("Aplicativos");
  await page
    .locator(".os-picks")
    .getByRole("button", { name: "WhatsApp" })
    .click();
  await page.waitForSelector(
    '.os-picks [aria-pressed=true]:has-text("WhatsApp")',
  );
  await click("Concluir");
  await page.waitForSelector('.app-rail [aria-label="WhatsApp"]');
  await click("Gerenciar espaços");
  await click("Papel de parede");
  await click("Bruma");
  await click("Duas páginas");
  await wait(150);
  await layout(2);
  await choose("Trabalho");
  await page.waitForSelector("[role=checkbox][aria-checked=true]");
  assert.ok((await ratio()) > 53);
  await choose("Estudos");
  await page.waitForSelector('.os-article img[src="solar.png"]');
  await page.reload();
  await page.waitForSelector('.os-article img[src="solar.png"]');
  await page.waitForSelector(".os-journal textarea:enabled");
  assert.equal(
    await page.locator(".os-journal textarea").inputValue(),
    "Luz e cor\n\n• Sombras azuladas durante o dia.\n• Reflexos quentes no entardecer.\n\nExercício\nPintar a mesma paisagem em dois horários.",
  );
  await choose("Gaming");
  await click("Gerenciar espaços");
  await page.waitForSelector('.os-modal button.os-theme:has-text("Bruma")');
  await layout(2);
  await click("Novo espaço");
  await page.getByLabel("Nome do espaço").fill("Equipe");
  await click("Criar espaço");
  await page.waitForSelector(
    '.os-select button[aria-pressed=true]:has-text("Equipe")',
  );
  await click("Gerenciar espaços");
  await click("Editar espaço");
  await click("Remover espaço");
  await click("Confirmar remoção");
  await page.waitForSelector(
    '.os-select button[aria-pressed=true]:has-text("Pessoal")',
  );
  await click("Quatro páginas");
  await wait(250);
  await layout(4);
  await page.setViewportSize({ width: 680, height: 600 });
  await shot("compacto");
  await choose("Estudos");
  await wait(200);
  await page.setViewportSize({ width: 1250, height: 830 });
  await wait(150);
  await layout(2);
  await click("Início");
  await page.waitForSelector(".home-canvas");
  await click("Espaços de trabalho");
  await page.waitForSelector(".os-shell");
  await layout(2);
  assert.equal(ctx.pages().length, 1);
  assert.deepEqual(failures, []);
  console.log(
    "OK espaços, temas, apps, notas, tarefas, divisão, redimensionamento, controle, restauração e tela compacta.",
  );
} catch (e) {
  await shot("erro");
  console.error(
    await page
      .locator("body")
      .innerText()
      .then((s) => s.slice(0, 600)),
  );
  throw e;
} finally {
  await ctx.close();
}
