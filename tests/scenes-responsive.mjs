import assert from "node:assert/strict";
import fs from "node:fs";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";

const dir = "artifacts/cenas";
fs.mkdirSync(dir, { recursive: true });
const { home, close } = await localPanel();
try {
  home.setDefaultTimeout(9500);
  await railButton(home, "Espaços de trabalho", "right");
  await railButton(home, "Trabalho");
  await home.locator(".scene-book textarea").fill("Meu roteiro");
  await railButton(home, "Nova cena");
  await home.keyboard.type("Cinema");
  await home.keyboard.press("Enter");
  await home.keyboard.press("Control+a");
  await home.keyboard.type("Janela de trabalho");
  await home.keyboard.press("Enter");
  await railButton(home, "Excluir cena", false);
  await home.evaluate(() => document.fonts.ready.then(() => true));
  for (const width of [1366, 1080, 944, 805, 705, 680, 620, 448, 390]) {
    await home.setViewportSize({ width, height: 690 });
    await home.waitForFunction((n) => innerWidth === n, width);
    await home.evaluate(
      () =>
        new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done(true))),
        ),
    );
    const exit = await railButton(
      home,
      "Sair das Cenas e restaurar divisão",
      false,
    );
    const panel = await home.locator(".orla-drawer").boundingBox();
    const main = await home.locator(".home-canvas").boundingBox();
    const rail = await home.locator(".app-rail").boundingBox();
    if (width === 805 || width === 390)
      await home.screenshot({ path: dir + "/compacta-" + width + ".png" });
    assert.ok(exit.x >= 0 && exit.x + exit.width <= width);
    assert.ok(panel.x >= rail.width && panel.x + panel.width <= main.x + 1);
    assert.ok(main.width + main.x <= width + 2);
    const clipped = await home.locator(".home-canvas").evaluate((canvas) => {
      const area = canvas.getBoundingClientRect();
      const issues = [];
      const inspect = (name, rect) => {
        if (rect.width && (rect.x < area.x - 1 || rect.right > area.right + 1))
          issues.push(name);
      };
      for (const el of canvas.querySelectorAll(
        "header button, footer button, .search, .shortcuts a i, .shortcuts .more",
      ))
        inspect(
          el.getAttribute("title") || el.className,
          el.getBoundingClientRect(),
        );
      const time = document.createRange();
      time.selectNodeContents(canvas.querySelector(".clock time"));
      inspect("relógio", time.getBoundingClientRect());
      return issues;
    });
    assert.deepEqual(
      clipped,
      [],
      "Controles fora da área útil em " + width + " px",
    );
    console.log(width, "px, área da nova guia", main.width, "px");
  }
  console.log("OK controles, relógio, atalhos e áreas de 390 a 1366 px.");
} finally {
  await close();
}
