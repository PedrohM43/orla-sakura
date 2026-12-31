import { until } from "./until.mjs";
// This test never navigates to a service. The test-only host records intended destinations.
import { localPanel } from "./integrated-fixture.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
const { ctx, home: p, close, command, log, snapshot } = await localPanel();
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
const rail = (name) =>
  p.locator(".app-rail").getByRole("button", { name, exact: true });
const initial = await snapshot();
const show = async (name, id, url) => {
  await rail(name).click();
  await button("Ajustar zoom de " + name).waitFor();
  const sent = await command("show", id);
  assert.equal(sent.url, url);
  assert.ok(sent.box.w > 260 && sent.box.h > 360);
  assert.deepEqual(await snapshot(), initial);
};
const dismiss = async () => {
  await button("Recolher aplicativo").click();
  await command("hide");
  await p.locator(".webview-slot").waitFor({ state: "hidden" });
  assert.deepEqual(await snapshot(), initial);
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

  await rail("Muse").waitFor();
  await until(
    p,
    async () => !!(await chrome.storage.session.get("started")).started,
  );
  await p.setViewportSize({ width: 1672, height: 834 });
  await p.evaluate(async () => await document.fonts.ready);
  await p.screenshot({ path: "artifacts/sakura.png", animations: "disabled" });
  assert.equal(await p.locator(".app-rail .social-button").count(), 6);
  assert.equal(requests.length, 0);
  assert.equal(await p.locator(".muse-panel,.webview-slot").count(), 0);
  pass("Seis apps sem abrir o Muse ou consultar serviços na nova aba");
  assert.deepEqual(
    (await log()).map((item) => item.op),
    ["init"],
  );
  await p.setViewportSize({ width: 390, height: 640 });
  await p.locator(".muse-panel").waitFor({ state: "hidden" });
  await rail("Muse").focus();
  await p.keyboard.press("Enter");
  await button("Ajustar zoom de Muse").waitFor();
  assert.equal((await command("show", "muse")).url, "https://muse.ai/");
  assert.equal(await p.locator(".muse-panel").count(), 0);
  assert.deepEqual(await snapshot(), initial);
  const main = await p.locator(".home-canvas").boundingBox();
  const drawer = await p.locator(".orla-drawer").boundingBox();
  assert.ok(main.width > 0 && main.x >= drawer.x + drawer.width - 1);
  await p.setViewportSize({ width: 1672, height: 834 });
  await rail("Muse").click();
  await command("hide");
  await p.locator(".webview-slot").waitFor({ state: "hidden" });
  await show("Muse", "muse", "https://muse.ai/");
  await dismiss();
  pass(
    "A estrela abre muse.ai diretamente pelo teclado e pelo clique na mesma janela",
  );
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
    const check = await until(
      p,
      () => {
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
      },
      null,
      { timeout: 4000 },
    );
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
    const control = rail(name);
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
  await rail("Início do Orla").focus();
  for (const [key, name] of [
    ["ArrowDown", "Espaços de trabalho"],
    ["ArrowDown", "Meu espaço"],
    ["ArrowDown", "Orla Player"],
    ["ArrowDown", "Orla Music"],
    ["ArrowDown", "WhatsApp"],
    ["End", "Configurações da barra"],
    ["ArrowDown", "Início do Orla"],
    ["ArrowUp", "Configurações da barra"],
    ["ArrowUp", "Ocultar barra do Orla"],
    ["ArrowUp", "Histórico"],
    ["ArrowUp", "Extensões e Chrome Web Store"],
    ["ArrowUp", "Bloqueador de anúncios"],
    ["ArrowUp", "Mover barra para a direita"],
    ["ArrowUp", "Dividir páginas"],
    ["ArrowUp", "Orla Control"],
    ["ArrowUp", "Adicionar aplicativo"],
    ["Home", "Início do Orla"],
  ]) {
    await p.keyboard.press(key);
    await active(name);
  }
  assert.equal(requests.length, 0);
  report.compactKeyboard = true;
  pass("Barra por teclado, personalização e comandos em janela compacta");
  await p.setViewportSize({ width: 1500, height: 870 });
  await show("WhatsApp", "whatsapp", "https://web.whatsapp.com/");
  await show("Discord", "discord", "https://discord.com/app");
  await dismiss();
  pass("WhatsApp e Discord no painel sem criar janelas ou abas");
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
  // A reorder belongs to this Space, leaving the common app catalog intact.
  // Verify both the stored position and the actual toolbar after reloading.
  const pinnedAt = async () => {
    const key = "orla.rail.v1:personal";
    const data = await chrome.storage.local.get(["apps", key]);
    const id = data[key]?.order.at(-2);
    const app = data.apps.find((entry) => entry.id === id);
    const visible = [
      ...document.querySelectorAll(".app-rail .social-button"),
    ].at(-2);
    return app?.name === "Orla Lab" && visible?.dataset.orlaItem === id
      ? app
      : false;
  };
  const saved = await until(p, pinnedAt);
  await button("Recolher painel").click();
  await p.bringToFront();
  await p.waitForFunction(
    () => !document.hidden && !document.querySelector("dialog[open]"),
  );
  await p.reload();
  await p.bringToFront();
  await p.waitForFunction(
    () => !document.hidden && !!document.querySelector(".app-rail"),
  );
  const pinned = await until(p, pinnedAt);
  assert.deepEqual(pinned, saved);
  assert.equal(pinned.name, "Orla Lab");
  assert.equal(pinned.url, "https://lab.orla.test/");
  await show("Orla Lab", pinned.id, "https://lab.orla.test/");
  await dismiss();
  await rail("Adicionar aplicativo").click();
  await p.getByTitle("Retirar Orla Lab").click();
  await button("Cancelar").click();
  await rail("Orla Lab").waitFor();
  await p.getByTitle("Retirar Orla Lab").click();
  await button("Retirar ícone").click();
  await until(
    p,
    async () => (await chrome.storage.local.get("apps")).apps.length === 6,
  );
  await button("Recolher painel").click();
  await rail("Orla Lab").waitFor({ state: "detached", timeout: 4000 });
  pass("App HTTPS adicionado, movido, mantido na recarga e removido");
  const beforeTools = await log();
  await rail("Configurações da barra").click();
  await button("Ferramentas do Muse").click();
  await p.getByLabel("Pergunte ao Muse").fill("Rascunho local");
  await button("Fechar o Muse").click();
  const local = await p.evaluate(async () =>
    JSON.stringify(await chrome.storage.local.get()),
  );
  const session = await p.evaluate(async () =>
    JSON.stringify(await chrome.storage.session.get()),
  );
  assert.ok(
    !local.includes("Rascunho local") && !session.includes("Rascunho local"),
  );
  assert.deepEqual(await log(), beforeTools);
  assert.deepEqual(requests, ["lab.orla.test"]);
  assert.deepEqual(await snapshot(), initial);
  pass(
    "O texto digitado no Muse não é enviado nem armazenado nas preferências",
  );
  if (
    await p.evaluate(() =>
      chrome.runtime.getManifest().permissions.includes("nativeMessaging"),
    )
  ) {
    await rail("Configurações da barra").click();
    const clear = button("Encerrar sessões do painel");
    const end = button("Encerrar todas");
    assert(!(await log()).some((m) => m.op === "clearSessions"));
    await clear.click();
    await button("Cancelar").click();
    const size = p.viewportSize();
    for (const width of [1000, 750]) {
      await p.setViewportSize({ width, height: Math.round(width * 0.58) });
      await clear.focus();
      await p.keyboard.press("Enter");
      await p
        .locator(".session-confirm button:focus")
        .waitFor({ timeout: 5000 });
      assert(
        await button("Cancelar").evaluate(
          (el) => el === document.activeElement,
        ),
      );
      await p.keyboard.press("Tab");
      assert(
        await end.evaluate(
          (el) =>
            el === document.activeElement &&
            el.getBoundingClientRect().right <= innerWidth &&
            el.getBoundingClientRect().bottom <= innerHeight &&
            el.scrollWidth <= el.clientWidth,
        ),
      );
      await p.keyboard.press("Escape");
      await p.locator(".panel-sessions .row:focus").waitFor({ timeout: 5000 });
    }
    await p.setViewportSize(size);
    assert(!(await log()).some((m) => m.op === "prepareClear"));
    await p.evaluate(async () =>
      chrome.storage.session.set({ testPanelClearError: true }),
    );
    await clear.click();
    await end.click();
    await p.locator(".session-error").waitFor();
    await p.evaluate(async () =>
      chrome.storage.session.remove("testPanelClearError"),
    );
    await clear.click();
    await p
      .locator(".session-confirm")
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await p
      .locator(".orla-toast")
      .first()
      .waitFor({ state: "hidden", timeout: 5000 });
    await p.screenshot({
      path: "artifacts/sessoes.png",
      animations: "disabled",
    });
    await end.click();
    await p.getByText(/Dados locais do painel apagados/).waitFor();
    const ops = (await log())
      .filter((m) => ["prepareClear", "clearSessions"].includes(m.op))
      .map((m) => m.op);
    assert.deepEqual(ops, [
      "prepareClear",
      "clearSessions",
      "prepareClear",
      "clearSessions",
    ]);
    assert.deepEqual(await snapshot(), initial);
    await button("Recolher painel").click();
    await show("Muse", "muse", "https://muse.ai/");
    await dismiss();
    pass(
      "O painel exige confirmação, mostra falhas e reabre sem criar abas após a limpeza",
    );
  }
  report.ok = true;
} finally {
  await close();
  fs.writeFileSync("artifacts/dock.json", JSON.stringify(report, null, 2));
}
