// A strict local test page, two ordinary tabs and a test-only native host.
// Actual bounds in Windows are checked by windows-panel.py --integrated.
import assert from "node:assert/strict";
import { railButton as click } from "./pane-controls.mjs";
import { origin } from "./browser.mjs";
import { localPanel } from "./integrated-fixture.mjs";
import { until } from "./until.mjs";
const { ctx, home, close, snapshot, command, log } = await localPanel({
  nativeSize: true,
  args: ["--window-size=1440,900"],
});
const url = "https://leitura.orla.test/",
  other = "https://estante.orla.test/";
const errors = [];
const counts = new Map();
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
async function frame(page) {
  const match = (f) => f.url().split("#")[0] === origin + "surface.html";
  const surface =
    page.frames().find(match) ||
    (await page.waitForEvent("framenavigated", {
      predicate: match,
      timeout: 7000,
    }));
  await surface.locator(".orla-drawer").waitFor({ timeout: 5000 });
  return surface;
}
const tool = (f, name) => f.getByRole("button", { name, exact: true });
const geometry = (page, left, right) =>
  until(
    page,
    ([l, r]) => {
      const b = document.querySelector("h1").getBoundingClientRect();
      return Math.abs(b.left - l) < 1 && Math.abs(innerWidth - b.right - r) < 1;
    },
    [left, right],
    { timeout: 5000 },
  );
try {
  await ctx.route(/^https?:\/\//, (route) => {
    const req = route.request();
    if (
      ![url, other].includes(req.url()) ||
      req.resourceType() !== "document"
    ) {
      errors.push(req.resourceType());
      return route.abort();
    }
    counts.set(req.url(), (counts.get(req.url()) || 0) + 1);
    return route.fulfill({
      contentType: "text/html",
      headers: {
        "content-security-policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; require-trusted-types-for 'script'",
        "x-frame-options": "DENY",
      },
      body: "<!doctype html><meta charset=utf-8><title>Site de teste</title><style>body{margin:0;min-height:260vh}h1{margin:0}</style><h1>Documento local</h1><textarea aria-label='Mensagem'></textarea>",
    });
  });
  const site = await ctx.newPage();
  await site.goto(url);
  const before = await snapshot();
  const rect = await click(site, "WhatsApp", false);
  assert.equal(
    await site.evaluate(
      () => document.querySelector("h1").getBoundingClientRect().left,
    ),
    46,
  );
  assert.equal(
    await site.evaluate(
      () => document.querySelectorAll("button,iframe").length,
    ),
    0,
  );
  await site.evaluate(() => scrollTo(0, 550));
  assert.deepEqual(await click(site, "WhatsApp", false), rect);
  await click(site, "Ocultar barra do Orla");
  await click(site, "Mostrar barra do Orla", false);
  assert.equal(
    await site.evaluate(
      () => document.querySelector("h1").getBoundingClientRect().left,
    ),
    0,
  );
  await site.reload();
  await click(site, "Mostrar barra do Orla");
  await click(site, "WhatsApp", false);
  assert.equal(counts.size, 1);
  console.log("OK fixed compact rail, closed shadow, CSP, hide, reload, show");
  // The window toolbar can connect once. It must not open an app.
  assert.deepEqual(
    (await log()).map((item) => item.op),
    ["init"],
  );
  await click(site, "Muse");
  const muse = await frame(site);
  await tool(muse, "Ajustar zoom de Muse").waitFor();
  assert.equal((await command("show", "muse")).url, "https://muse.ai/");
  assert.equal(await muse.locator(".muse-panel").count(), 0);
  await geometry(site, 396, 0);
  assert.deepEqual(await snapshot(), before);
  await click(site, "Muse");
  await command("hide");
  await geometry(site, 46, 0);
  assert.deepEqual(await snapshot(), before);
  console.log(
    "OK muse.ai diretamente na barra dos sites, sem aba nem janela extra",
  );
  await site.getByLabel("Mensagem").fill("Rascunho da leitura");
  const books = await ctx.newPage();
  await books.goto(other);
  await books.getByLabel("Mensagem").fill("Rascunho da estante");
  await site.bringToFront();
  await click(site, "WhatsApp", false);
  const original = await snapshot();
  const show = async (page, name, id, href) => {
    await click(page, name);
    const f = await frame(page);
    await tool(f, "Ajustar zoom de " + name).waitFor({ timeout: 5500 });
    const message = await command("show", id);
    assert.equal(message.url, href);
    assert.deepEqual(await snapshot(), original);
    return f;
  };
  const side = await show(
    site,
    "WhatsApp",
    "whatsapp",
    "https://web.whatsapp.com/",
  );
  await geometry(site, 396, 0);
  await tool(side, "Abrir à esquerda dos ícones").click();
  await tool(side, "Abrir à direita dos ícones").waitFor();
  // The toolbar and the site's layout refresh separately. The overall
  // inset stays at 396 px in both orders, so also check the app's edge.
  await until(
    site,
    (slot) => slot.getBoundingClientRect().left === 0,
    await side.frameElement(),
    { timeout: 5000 },
  );
  await geometry(site, 396, 0);
  assert.ok((await click(site, "WhatsApp", false)).x >= 350);
  await click(site, "Mover barra para a direita");
  await geometry(site, 0, 396);
  await show(site, "Discord", "discord", "https://discord.com/app");
  await books.bringToFront();
  const second = await frame(books);
  await tool(second, "Ajustar zoom de Discord").waitFor();
  await geometry(books, 0, 396);
  await show(books, "Instagram", "instagram", "https://www.instagram.com/");
  await click(books, "Instagram");
  await geometry(books, 0, 46);
  await command("hide");
  await show(books, "Telegram", "telegram", "https://web.telegram.org/");
  await click(books, "Ocultar barra do Orla");
  await geometry(books, 0, 0);
  await command("hide");
  await click(books, "Mostrar barra do Orla");
  await geometry(books, 0, 396);
  await command("show", "telegram");
  console.log(
    "OK apps na mesma janela, dois lados, troca de página e restauração.",
  );
  await click(books, "Configurações da barra");
  const settings = await frame(books);
  const preview = () =>
    settings.locator(".bar-preview").getAttribute("aria-label");
  await settings.locator(".bar-preview").waitFor();
  assert.ok((await preview()).endsWith("Ícones, App, Página"));
  await tool(settings, "Direita").click();
  await tool(settings, "À esquerda").click();
  await until(settings, () =>
    document
      .querySelector(".bar-preview")
      ?.getAttribute("aria-label")
      .endsWith("Página, App, Ícones"),
  );
  await tool(settings, "Sobreposição").click();
  await geometry(books, 0, 46);
  await books.reload();
  const restored = await frame(books);
  await restored.locator(".bar-preview").waitFor();
  assert.ok(
    (
      await restored.locator(".bar-preview").getAttribute("aria-label")
    ).endsWith("Página, App, Ícones"),
  );
  await geometry(books, 0, 46);
  await tool(restored, "Lado a lado").click();
  await geometry(books, 0, 396);
  await tool(restored, "Recolher painel").click();
  // Confirm that the originating page has closed its drawer before
  // deactivating it. A hidden surface can no longer issue pane commands.
  await geometry(books, 0, 46);
  await site.bringToFront();
  await geometry(site, 0, 46);
  assert.equal(
    await site.getByLabel("Mensagem").inputValue(),
    "Rascunho da leitura",
  );
  assert.deepEqual(await snapshot(), original);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    [...counts.entries()],
    [
      [url, 2],
      [other, 2],
    ],
  );
  assert.ok(!JSON.stringify(await log()).includes("Rascunho"));
  console.log(
    "OK configuração persistente, sobreposição opcional e rascunho da leitura preservado.",
  );
} finally {
  await close();
}
