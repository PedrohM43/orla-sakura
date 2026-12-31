import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { engine } from "./browser.mjs";

const guide = path.resolve(process.argv[2] || "docs/COMECE-AQUI.html");
const source = path.resolve("docs/COMECE-AQUI.html");
const packaged = guide !== source;
const images = path.resolve(
  path.dirname(guide),
  packaged ? "extension" : "../assets",
);
const expected = fs.readFileSync(source, "utf8").replaceAll("\r\n", "\n");
const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
assert(expected.includes("Guia rápido · " + version + "</span>"));
assert.equal(
  fs.readFileSync(guide, "utf8").replaceAll("\r\n", "\n"),
  packaged ? expected.replaceAll("../assets/", "./extension/") : expected,
);
const allowed = new Set(
  [
    guide,
    ...["mark.svg", "sakura.png", "luar.png"].map((n) => path.join(images, n)),
  ].map((p) => pathToFileURL(p).href),
);
const browser = await chromium.launch({
  executablePath: engine,
  chromiumSandbox: true,
});
try {
  const p = await browser.newPage({ offline: true, locale: "pt-BR" });
  const issues = [];
  p.on("request", (r) => {
    if (!allowed.has(r.url())) issues.push(r.url());
  });
  p.on("requestfailed", (r) => issues.push(r.url()));
  p.on("pageerror", (e) => issues.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") issues.push(m.text());
  });
  await p.goto(pathToFileURL(guide).href);
  await p.evaluate(() =>
    Promise.all([...document.images].map((img) => img.decode())),
  );
  assert.equal(await p.locator("script,iframe,object,embed,form").count(), 0);
  assert.equal(await p.locator("img").count(), 3);
  assert.equal(await p.getByRole("radio").count(), 2);
  const sections = [
    "Orla Music",
    "Janela anônima do Orla",
    "Layouts do Player e atalhos da barra",
    "Foco Inteligente e largura da barra",
    "Orla Player",
    "Espaços inteligentes e Orla Control 2.0",
    "WhatsApp e redes sociais",
    "Adicionar ou reorganizar apps",
    "Conversar com o Muse",
    "Separar trabalho, estudo e uso pessoal",
  ];
  assert.deepEqual(
    (await p.locator("details > summary").allTextContents()).map((s) =>
      s.trim(),
    ),
    sections,
  );
  assert.equal(await p.locator("kbd").count(), 5);
  await p.keyboard.press("Tab");
  assert(await p.locator("#dia").evaluate((e) => e === document.activeElement));
  await p.keyboard.press("ArrowRight");
  assert(await p.locator("#noite").isChecked());
  assert(await p.locator(".luar").isVisible());
  assert(!(await p.locator(".sakura").isVisible()));
  await p.locator('label[for="dia"]').click();
  assert(await p.locator(".sakura").isVisible());
  let opened = false;
  fs.mkdirSync(".cache", { recursive: true });
  for (const [width, height] of [
    [1366, 890],
    [768, 920],
    [390, 844],
    [320, 640],
  ]) {
    await p.setViewportSize({ width, height });
    if (!opened) {
      for (
        let count = await p.locator("details:not([open]) summary").count();
        count > 0;
        count--
      ) {
        // Reacquire the next folded section after each DOM state change.
        await p.locator("details:not([open]) summary").first().click();
      }
      assert.equal(await p.locator("details[open]").count(), sections.length);
      const player = p.locator("details[open]").filter({
        has: p.locator("summary", { hasText: "Orla Player" }),
      });
      assert(
        await player
          .getByText("Enviar para o Orla Player", { exact: true })
          .isVisible(),
      );
      assert.match(
        await player.innerText(),
        /mantenha a aba de origem aberta/i,
      );
      assert.match(await player.innerText(), /Devolver aba ao navegador/);
      const music = p.locator("details[open]").filter({
        has: p.locator("summary", { hasText: "Orla Music" }),
      });
      for (const name of [
        "Voltar ao Player",
        "Navegar",
        "No Player",
        "Rodapé",
        "Ocultar",
      ])
        assert(await music.getByText(name, { exact: true }).isVisible());
      assert(
        await p.getByText("Ctrl+Shift+N", { exact: true }).first().isVisible(),
      );
      const spaces = p.locator("details[open]").filter({
        has: p.locator("summary", { hasText: "Espaços inteligentes" }),
      });
      for (const name of [
        "Conversa",
        "Trabalho",
        "Cinema",
        "Gaming",
        "Estudos",
        "Voltar à aba",
        "Editar apps",
        "Editar sites",
      ])
        assert(await spaces.getByText(name, { exact: true }).isVisible(), name);
      opened = true;
    }
    for (const theme of ["noite", "dia"]) {
      await p.locator('label[for="' + theme + '"]').click();
      assert(await p.locator("#" + theme).isChecked());
      const layout = await p.evaluate(() => {
        const rect = document.querySelector("article").getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          clipped: [
            ...document.querySelectorAll(
              "article h1, article p, article small, .switch",
            ),
          ].some((e) => {
            const box = e.getBoundingClientRect();
            return (
              box.left < rect.left ||
              box.right > rect.right ||
              box.bottom > rect.bottom ||
              box.top < rect.top
            );
          }),
        };
      });
      assert.deepEqual(layout, { overflow: 0, clipped: false }, width + "px");
      if (
        (width === 1366 && theme === "dia") ||
        (width === 390 && theme === "noite")
      ) {
        await p.evaluate(() => scrollTo(0, 0));
        await p.screenshot({ path: ".cache/guia-" + width + ".png" });
      }
    }
  }
  assert.deepEqual(issues, []);
  console.log(
    "OK guia offline, duas paisagens, dez seções, cinco modos, quatro larguras e navegação pelo teclado",
  );
} finally {
  await browser.close();
}
