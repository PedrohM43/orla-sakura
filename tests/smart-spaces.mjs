import assert from "node:assert/strict";
import { localPanel } from "./integrated-fixture.mjs";
const { ctx, home: page, close } = await localPanel();
page.setDefaultTimeout(9000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const button = (name) =>
  page.getByRole("button", { name, exact: true }).first();
const click = async (name) => button(name).click();
const key = async (code) => page.keyboard.press("Alt+Shift+Digit" + code);
const active = async (label) =>
  page
    .locator(".os-select button[aria-pressed=true]")
    .filter({ hasText: label })
    .waitFor();
const current = () =>
  page.evaluate(async () => {
    const store = (await chrome.storage.local.get("orla.spaces.v1"))[
      "orla.spaces.v1"
    ];
    return store.list.find((s) => s.id === store.recent);
  });
const order = () =>
  page
    .locator(".os-cell")
    .evaluateAll((all) => all.map((c) => Number(c.dataset.cell)));
const ui = async () => {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  return page.evaluate(() => {
    const rect = (s) => document.querySelector(s)?.getBoundingClientRect();
    const bar = rect(".os-topbar"),
      desk = rect(".os-desk"),
      ctrl = rect(".os-control-side"),
      footer = rect(".os-footer");
    if (desk?.width === 0 && ctrl?.width > 0) return "ok";
    if (!bar || !desk || !footer || bar.bottom >= footer.top) return "ausente";
    if (ctrl && (ctrl.left < desk.right || footer.right > ctrl.left))
      return "sobreposição do Control";
    const cells = Array.from(document.querySelectorAll(".os-cell"), (c) =>
      c.getBoundingClientRect(),
    );
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.top < bar.bottom || c.right > desk.right || c.left < desk.left)
        return "barra ou largura";
      if (desk.width > 510 && c.bottom > footer.top) return "rodapé";
      if (
        cells
          .slice(i + 1)
          .some(
            (v) =>
              Math.min(v.right, c.right) > Math.max(v.left, c.left) &&
              Math.min(v.bottom, c.bottom) > Math.max(v.top, c.top),
          )
      )
        return "células cruzadas";
    }
    return "ok";
  });
};
try {
  await click("Espaços de trabalho");
  await active("Pessoal");
  await click("Abrir Orla Control");
  await key(4);
  await active("Gaming");
  assert.deepEqual(await order(), [0, 1, 2]);
  const tile = page.locator(".os-cell");
  const [a, b, c] = await Promise.all(
    [0, 1, 2].map((i) => tile.nth(i).boundingBox()),
  );
  assert(a.width > b.width && a.height > b.height + c.height && b.x === c.x);
  await click("Salvar layout");
  await button("Layout salvo").waitFor();
  await page
    .locator('[data-cell="2"] .os-grip')
    .dragTo(page.locator('[data-cell="0"]'), {
      targetPosition: { x: 105, y: 58 },
    });
  await page.waitForSelector('.os-cell:first-child[data-cell="2"]');
  assert.deepEqual(await order(), [2, 1, 0]);
  await page.locator(".os-y").press("ArrowUp");
  await page.waitForSelector('.os-stage[style*="49%"]');
  await click("Duas páginas");
  await page.waitForSelector(".os-stage-2");
  await click("Restaurar layout");
  await click("Restaurar");
  await page.waitForSelector(".os-stage-3");
  assert.deepEqual(await order(), [0, 1, 2]);
  assert.equal((await current()).y, 53);
  await page.getByRole("switch", { name: "Modo Economia" }).click();
  await page.waitForSelector(
    ".oc-modes button:nth-child(2)[aria-checked=true]",
  );
  assert.equal((await current()).mode, "saving");
  await click("Trabalho");
  await active("Trabalho");
  assert.equal(await page.locator(".oc-modes [aria-checked=true]").count(), 0);
  await page.getByLabel("Minhas notas").fill("Preservar minhas notas");
  await key(4);
  // Text inputs own their shortcuts. Do not change workspace while writing.
  await active("Trabalho");
  await page.getByLabel("Minhas notas").blur();
  await key(4);
  await active("Gaming");
  assert.equal((await current()).mode, "saving");
  await page.reload();
  await active("Gaming");
  assert.equal(
    await page
      .getByRole("switch", { name: "Modo Economia" })
      .getAttribute("aria-checked"),
    "true",
  );
  await click("Trabalho");
  await active("Trabalho");
  await page.waitForSelector(".os-notes textarea:enabled");
  assert.equal(
    await page.getByLabel("Minhas notas").inputValue(),
    "Preservar minhas notas",
  );
  await ctx.route("https://*.orla.test/**", (r) =>
    r.fulfill({ contentType: "text/html", body: "<p>Tab</p>" }),
  );
  await page.evaluate(async () => {
    for (const url of [
      "https://leitura.orla.test/curso",
      "https://outra.orla.test/aula",
      "https://acesso.orla.test/inicio?invalido=1",
      "https://sair.orla.test/#codigo",
    ])
      await chrome.tabs.create({ url, active: false });
  });
  await click("Abas abertas");
  await page.waitForSelector(".os-tabline");
  assert.equal(await page.locator(".os-tabline button").count(), 2);
  await page
    .locator('[title="https://leitura.orla.test/curso"]')
    .dragTo(page.locator('[data-cell="1"]'));
  await page.waitForSelector('[data-web="1"]');
  assert.equal(
    (await current()).slots[1].url,
    "https://leitura.orla.test/curso",
  );
  await click("Abas abertas");
  await page.locator('[title="https://outra.orla.test/aula"]').click();
  await page.locator('[data-cell="2"] .os-dropzone').click();
  await page.waitForSelector('[data-web="2"]');
  assert.equal((await current()).slots[2].url, "https://outra.orla.test/aula");
  assert.equal(
    await page.evaluate(
      async () => (await chrome.tabs.query({ currentWindow: true })).length,
    ),
    5,
  );
  await click("Gaming");
  await active("Gaming");
  for (const [width, height] of [
    [1440, 900],
    [1260, 740],
    [1024, 590],
    [815, 600],
    [680, 620],
    [490, 710],
    [1260, 740],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(80);
    assert.equal(await ui(), "ok", "Layout " + width);
  }
  await click("Recolher Orla Control");
  await page.waitForSelector(".os-control-side", { state: "hidden" });
  await page.reload();
  await active("Gaming");
  await button("Abrir Orla Control").waitFor();
  await click("Duas páginas");
  await page.waitForSelector(".os-stage-2");
  await click("Gerenciar espaços");
  await click("Usar layout inicial");
  await click("Usar layout inicial");
  await page.waitForSelector(".os-stage-3");
  assert.equal((await current()).mode, "saving");
  await button("Layout salvo").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "OK três páginas, alças e abas arrastáveis, teclado, modo por espaço, layout salvo, dimensões, notas e retomada.",
  );
} finally {
  await close();
}
