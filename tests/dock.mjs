import { until } from "./until.mjs";
/** Local-only end-to-end test. Intercept every web origin, including the official app URLs. */
import { browser, origin } from "./browser.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
const { ctx, page: p } = await browser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const slow = process.env.ORLA_TEST_SLOW === "1";
const timeout = slow ? 90000 : 30000;
p.setDefaultTimeout(timeout);
const report = {
  version: ctx.browser().version(),
  serviceResponses: "local fixtures, no accounts",
  checks: [],
};
const pass = (msg) => {
  console.log("OK", msg);
  report.checks.push(msg);
};
const requests = [];
const button = (name) => p.getByRole("button", { name, exact: true }).first();
const app = (id) => p.locator('[data-app="' + id + '"]');
const pair = () =>
  p.evaluate(async () =>
    (await chrome.tabs.query({ currentWindow: true }))
      .filter((t) => t.splitViewId >= 0)
      .map((t) => ({ url: t.url, split: t.splitViewId })),
  );
const waitPair = (host) =>
  until(
    p,
    async (host) => {
      const pages = (await chrome.tabs.query({ currentWindow: true })).filter(
        (t) => t.splitViewId >= 0,
      );
      return (
        pages.length === 2 &&
        pages[0].splitViewId === pages[1].splitViewId &&
        pages[0].status === "complete" &&
        !pages[0].pendingUrl &&
        pages[0].title === "Orla local" &&
        pages[0].url.startsWith("https://" + host + "/")
      );
    },
    host,
    { timeout: slow ? 60000 : 16000 },
  );
const closePair = async () => {
  await button("Encerrar divisão do app").click();
  await until(
    p,
    async () =>
      !(await chrome.tabs.query({ currentWindow: true })).some(
        (t) => t.splitViewId >= 0,
      ),
  );
};
try {
  await ctx.route(/^https?:\/\//, (route) => {
    const u = new URL(route.request().url());
    requests.push(u.hostname);
    return route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Orla local</title><p>Página local de teste</p>",
    });
  });
  await p.waitForURL(origin + "index.html");
  await p.locator(".muse-panel").waitFor();
  await until(
    p,
    async () => !!(await chrome.storage.session.get("started")).started,
  );
  await p.setViewportSize({ width: 1672, height: 834 });
  await p.evaluate(async () => await document.fonts.ready);
  await p.screenshot({ path: "artifacts/sakura.png", animations: "disabled" });
  assert.equal(await p.locator(".app-rail .social-button").count(), 6);
  assert.equal(requests.length, 0);
  pass("Painel local e seis apps sem consulta externa na abertura");
  const homeDisabled = (next) =>
    p.waitForFunction(
      (v) => document.querySelector(".home-canvas").inert === v,
      next,
    );
  await p.setViewportSize({ width: 320, height: 650 });
  await homeDisabled(true);
  await p.getByLabel("Pergunte ao Muse").focus();
  for (let i = 0; i < 6; i++) {
    await p.keyboard.press("Tab");
    assert(
      !(await p.evaluate(
        () => !!document.activeElement?.closest(".home-canvas"),
      )),
    );
  }
  await p.getByLabel("Pergunte ao Muse").focus();
  await p.keyboard.press("Escape");
  await homeDisabled(false);
  assert(await app("muse").evaluate((b) => b === document.activeElement));
  await app("muse").click();
  await homeDisabled(true);
  await p.setViewportSize({ width: 1672, height: 834 });
  await homeDisabled(false);
  pass("Teclado e foco respeitam o painel ao abrir, reduzir, ampliar e fechar");
  await button("Fechar o Muse").click();
  await p.screenshot({
    path: "artifacts/sakura-home.png",
    animations: "disabled",
  });
  await button("Próxima paisagem").click();
  await p.locator(".scene4.scenery").waitFor();
  await p.reload();
  await p.locator(".luar .scene4.scenery").waitFor();
  await p.locator(".muse-panel").waitFor({ state: "hidden" });
  await p.evaluate(async () => {
    await document.fonts.ready;
    const bg = new Image();
    bg.src = "luar.png";
    await bg.decode();
  });
  await p.screenshot({ path: "artifacts/luar.png", animations: "disabled" });
  await button("Paisagem anterior").click();
  await p.locator(".scene3.scenery").waitFor();
  pass("Luar persiste após reiniciar a página e volta a Sakura");
  for (const [width, height] of [
    [1920, 1080],
    [1280, 720],
    [960, 600],
    [728, 900],
    [800, 480],
    [390, 844],
    [350, 650],
  ]) {
    await p.setViewportSize({ width, height });
    const check = await p.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const main = box(".search"),
        rail = box(".app-rail"),
        tiles = box(".shortcuts"),
        footer = box("footer");
      return (
        main.left >= rail.right &&
        main.right <= innerWidth + 1 &&
        tiles.bottom <= footer.top + 6 &&
        document.documentElement.scrollWidth <= innerWidth
      );
    });
    assert(check, "Layout " + width + " × " + height);
  }
  pass("Sete dimensões sem sobreposição da pesquisa, rodapé ou atalhos");
  await p.setViewportSize({ width: 390, height: 460 });
  const settings = button("Personalizar");
  assert(await settings.isVisible());
  await settings.click();
  await button("Fechar").click();
  const palette = button("Comandos da nova aba");
  assert(await palette.locator("svg").isVisible());
  await palette.focus();
  await p.keyboard.press("Enter");
  await p.getByLabel("Buscar comando").waitFor();
  await button("Fechar").click();
  const search = p.getByLabel("Pesquisar ou digitar endereço");
  await search.fill("pesquisa de teste");
  assert(!(await palette.isVisible()));
  assert(await button("Ir").isVisible());
  await search.fill("");
  const active = async (name) => {
    const control = button(name);
    assert(
      await control.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return (
          el === document.activeElement &&
          el.contains(
            document.elementFromPoint(
              box.x + box.width / 2,
              box.y + box.height / 2,
            ),
          )
        );
      }),
      "Foco visível em " + name,
    );
  };
  await button("Início").focus();
  await p.keyboard.press("ArrowDown");
  await active("WhatsApp");
  await p.keyboard.press("End");
  await active("Opções do Orla");
  await p.keyboard.press("ArrowDown");
  await active("Painel do Orla");
  await p.keyboard.press("ArrowUp");
  await active("Opções do Orla");
  await p.keyboard.press("ArrowUp");
  await p.keyboard.press("ArrowUp");
  await active("Adicionar aplicativo");
  await p.keyboard.press("Home");
  await active("Painel do Orla");
  assert.equal(requests.length, 0);
  report.compactKeyboard = true;
  pass("Barra por teclado, personalização e comandos em janela compacta");
  await p.setViewportSize({ width: 1500, height: 870 });
  await app("whatsapp").click();
  await waitPair("web.whatsapp.com");
  assert.equal((await pair())[0].url, "https://web.whatsapp.com/");
  await app("discord").click();
  await waitPair("discord.com");
  await closePair();
  pass(
    "WhatsApp e Discord no lado esquerdo, troca e fechamento da divisão sem fechar apps",
  );
  const candidate = await ctx.newPage();
  await candidate.goto("https://lab.orla.test/inbox/100?draft=demo#local");
  await p.bringToFront();
  await button("Adicionar aplicativo").click();
  await p
    .getByLabel("Usar site aberto")
    .selectOption({ label: "lab.orla.test" });
  assert.equal(
    await p.getByLabel("Endereço HTTPS", { exact: true }).inputValue(),
    "https://lab.orla.test/",
  );
  assert.equal(
    await p.getByLabel("Nome do app", { exact: true }).inputValue(),
    "lab.orla.test",
  );
  assert(
    !(await p
      .locator("select")
      .evaluateAll((fields) =>
        fields.some((field) => field.outerHTML.includes("draft=demo")),
      )),
  );
  await candidate.close();
  pass("Fixação pela aba aberta sugere só o site sem caminho nem parâmetros");
  await p.getByLabel("Nome do app", { exact: true }).fill("Orla Lab");
  await button("Adicionar à barra").click();
  await p.getByTitle("Subir Orla Lab").click();
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("apps")).apps.at(-2)?.name === "Orla Lab",
  );
  await button("Fechar").click();
  // A tab was closed and two native splits were removed. Wait for the
  // previously active tab to regain visibility before testing a fresh load.
  await p.bringToFront();
  await p.waitForFunction(
    () => !document.hidden && !document.querySelector("dialog[open]"),
  );
  await p.reload();
  await p.bringToFront();
  await p.waitForFunction(
    () => !document.hidden && !!document.querySelector(".app-rail"),
  );
  const pinned = await p.evaluate(async () =>
    (await chrome.storage.local.get("apps")).apps.at(-2),
  );
  assert.equal(pinned.name, "Orla Lab");
  assert.equal(pinned.url, "https://lab.orla.test/");
  await button("Orla Lab").click();
  await waitPair("lab.orla.test");
  await closePair();
  await button("Adicionar aplicativo").click();
  await p.getByTitle("Retirar Orla Lab").click();
  await until(
    p,
    async () => (await chrome.storage.local.get("apps")).apps.length === 6,
  );
  await button("Fechar").click();
  pass("App HTTPS personalizado adicionado, movido, reaberto e removido");
  await app("muse").click();
  await button("Abrir muse.ai").click();
  await waitPair("muse.ai");
  assert.equal((await pair())[0].url, "https://muse.ai/");
  await closePair();
  pass("Botão do Muse abre a origem oficial sem parâmetros de conteúdo");
  const rail = await ctx.newPage();
  rail.setDefaultTimeout(timeout);
  await rail.setViewportSize({ width: 64, height: 810 });
  await rail.goto(origin + "rail.html");
  await rail.locator('[data-app="muse"]').waitFor();
  assert.equal(
    await rail.evaluate(() => document.documentElement.scrollWidth),
    64,
  );
  await rail.bringToFront();
  await rail.screenshot({ path: "artifacts/rail.png", animations: "disabled" });
  pass("Página do trilho nativo cabe em 64 px");
  await rail.close();
  await p.bringToFront();
  await p.setViewportSize({ width: 1370, height: 830 });
  await app("muse").click();
  const text = p.getByLabel("Pergunte ao Muse");
  await text.fill("Rascunho local em outra superfície");
  await button("Adicionar aplicativo").click();
  await button("Manter barra ao navegar").click();
  const panelIs = async (open) =>
    until(
      p,
      // The compiled browser can also host rail.html as a SIDE_PANEL view.
      // Only panel.html represents the panel opened by this command.
      async (open) =>
        (
          await chrome.runtime.getContexts({
            contextTypes: ["SIDE_PANEL"],
            documentUrls: [chrome.runtime.getURL("panel.html")],
          })
        ).length === (open ? 1 : 0),
      open,
    );
  await panelIs(true);
  await p.locator(".app-rail").waitFor({ state: "hidden", timeout: 8000 });
  assert.equal(
    await p.locator(".home-canvas").evaluate((el) => el.inert),
    false,
  );
  const windowId = await p.evaluate(
    async () => (await chrome.windows.getCurrent()).id,
  );
  const url = origin + "index.html#other-window";
  const secondWindow = await p.evaluate(
    async (url) => (await chrome.windows.create({ url, focused: true })).id,
    url,
  );
  assert.notEqual(secondWindow, windowId);
  try {
    await until(
      p,
      (url) =>
        chrome.extension
          .getViews()
          .some(
            (w) =>
              w.location.href === url &&
              w.document.querySelector(".app-rail:not(.dock-suspended)"),
          ),
      url,
    );
    const state = await p.evaluate(
      async ([first, second]) => {
        const storage = await chrome.storage.session.get();
        return [
          storage["panelOpen:" + first],
          !!storage["panelOpen:" + second],
        ];
      },
      [windowId, secondWindow],
    );
    assert.deepEqual(state, [true, false]);
  } finally {
    await p.evaluate((id) => chrome.windows.remove(id), secondWindow);
  }
  await p.bringToFront();
  await p.evaluate(
    (windowId) => chrome.sidePanel.close({ windowId }),
    windowId,
  );
  await panelIs(false);
  await p.locator(".app-rail").waitFor({ state: "visible", timeout: 8000 });
  await text.waitFor({ state: "visible", timeout: 8000 });
  assert.equal(await text.inputValue(), "Rascunho local em outra superfície");
  const session = await p.evaluate(async () =>
    JSON.stringify(await chrome.storage.session.get()),
  );
  assert(!session.includes("Rascunho local"));
  pass(
    "Barra persistente isolada por janela, sem ícones duplicados ou perda do rascunho",
  );
  report.ok = true;
} catch (error) {
  console.log(
    ctx.pages().map((page) => page.url()),
    requests,
  );
  console.log("estado da janela", await pair().catch(() => null));
  const diagnostics = await p
    .evaluate(async () => ({
      visible: !document.hidden,
      loaded: document.readyState,
      dialog: !!document.querySelector("dialog[open]"),
      rendered: Array.from(
        document.querySelectorAll(".app-rail [data-app]"),
        (node) => node.getAttribute("aria-label"),
      ),
      persisted: ((await chrome.storage.local.get("apps")).apps || []).map(
        (x) => x.name,
      ),
    }))
    .catch(() => null);
  console.log("Detalhes da barra", diagnostics);
  await p
    .screenshot({ path: ".cache/dock-fail.png", timeout: 8000 })
    .catch(() => {});
  throw error;
} finally {
  await ctx.close();
  fs.writeFileSync("artifacts/dock.json", JSON.stringify(report, null, 2));
}
