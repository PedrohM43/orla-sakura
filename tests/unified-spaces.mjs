// Exercise the real Chromium activation and storage paths. Only the WebView
// transport is simulated here. The native test uses isolated loopback sites.
import assert from "node:assert/strict";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const { ctx, home, close, snapshot, log } = await localPanel();
const errors = [];
const sourceURL = "https://redacao.orla.test/rascunho";
const previous = "orla.spaceReturn:";
const button = (name) =>
  home.getByRole("button", { name, exact: true }).first();
const select = async (name) => {
  await home
    .locator(".os-select")
    .getByRole("button", { name, exact: true })
    .click();
  await home.waitForFunction(
    (name) => document.title === name + " · Orla",
    name,
  );
};
const waitActive = async (id) =>
  until(
    home,
    async (id) =>
      (await chrome.tabs.query({ currentWindow: true, active: true }))[0]
        ?.id === id,
    id,
    { timeout: 8500 },
  );
const activeId = () =>
  home.evaluate(
    async () =>
      (await chrome.tabs.query({ currentWindow: true, active: true }))[0].id,
  );
const tileSet = async (hosts) => {
  await until(
    home,
    async (hosts) => {
      const msg =
        (await chrome.storage.session.get("testMessages")).testMessages || [];
      const rows = msg
        .filter((m) => m.op === "tile")
        .slice(-4)
        .filter((m) => m.body.op === "show");
      return (
        rows.length === hosts.length &&
        hosts.every((host) =>
          rows.some((m) => new URL(m.body.url).host === host),
        )
      );
    },
    hosts,
    { timeout: 9000 },
  );
  return (await log())
    .filter((m) => m.op === "tile")
    .slice(-4)
    .filter((m) => m.body.op === "show")
    .map((m) => m.body)
    .sort((a, b) => a.box.x - b.box.x);
};
const checkFit = async (width, height) => {
  await home.setViewportSize({ width, height });
  await home.evaluate(() => document.fonts.ready.then(() => true));
  const layout = await home.evaluate(async () => {
    await new Promise((ok) =>
      requestAnimationFrame(() => requestAnimationFrame(ok)),
    );
    const rect = (s) =>
      document.querySelector(s).getBoundingClientRect().toJSON();
    return {
      shell: rect(".os-desk"),
      back: rect(".os-return"),
      nav: rect(".os-select"),
      footer: rect(".os-footer"),
      grid: rect(".os-stage"),
      overflow:
        document.querySelector(".os-footer").scrollWidth -
        document.querySelector(".os-footer").clientWidth,
      cells: [...document.querySelectorAll(".os-cell")].map((el) =>
        el.getBoundingClientRect().toJSON(),
      ),
    };
  });
  assert.ok(
    layout.back.x >= layout.shell.x &&
      layout.back.right <= layout.shell.right + 1 &&
      layout.back.width >= 26,
    JSON.stringify(layout),
  );
  assert.ok(
    layout.nav.width > 90 &&
      layout.back.bottom <= layout.grid.top &&
      layout.footer.top >= layout.grid.bottom,
  );
  assert.ok(
    layout.overflow <= 2,
    "rodapé em " + width + "px excede em " + layout.overflow + "px",
  );
  for (const cell of layout.cells) {
    assert(
      cell.width > 95 &&
        cell.x >= layout.shell.x &&
        cell.right <= layout.shell.right + 1,
    );
  }
};
try {
  ctx.setDefaultTimeout(11000);
  home.on("pageerror", (e) => errors.push(e.message));
  await home.setViewportSize({ width: 1420, height: 840 });
  const board = await activeId();
  assert.equal(await button("Cenas").count(), 0);
  await button("Espaços de trabalho").click();
  await home.locator(".os-return:enabled").waitFor();
  await button("Voltar à aba").click();
  await home.locator(".home-canvas").waitFor();
  assert.equal(await activeId(), board);
  assert.equal(ctx.pages().length, 1);
  await ctx.route("https://*.orla.test/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Redação</title><body style='height:3500px'><textarea></textarea></body>",
    }),
  );
  const draft = await ctx.newPage();
  await draft.goto(sourceURL);
  await draft.locator("textarea").fill("Meu texto ainda não enviado");
  const before = await draft.evaluate(() => {
    window.scrollTo(0, 567);
    return { y: scrollY, t: performance.timeOrigin };
  });
  const first = await activeId();
  assert.notEqual(first, board);
  const original = await snapshot();
  await railButton(draft, "Espaços de trabalho");
  await waitActive(board);
  await home.locator(".os-return:enabled").waitFor();
  const row = await home
    .locator(".os-select button")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  assert.deepEqual(row, [
    "Pessoal",
    "Conversa",
    "Trabalho",
    "Cinema",
    "Gaming",
    "Estudos",
  ]);
  assert(!(await log()).some((m) => m.op === "tile" && m.body.op === "show"));
  await select("Conversa");
  const talk = ["web.whatsapp.com", "www.instagram.com", "discord.com"];
  const initial = await tileSet(talk);
  assert.deepEqual(
    initial.map((m) => new URL(m.url).host),
    talk,
  );
  assert.ok(initial.every((m) => Math.abs(m.box.w - initial[0].box.w) <= 1));
  assert.ok(initial[0].box.x + initial[0].box.w < initial[1].box.x);
  await home.locator(".os-x").press("ArrowRight");
  await home.waitForSelector('.os-stage[style*="54%"]');
  await home.locator(".os-y").press("ArrowLeft");
  await home.waitForSelector('.os-stage[style*="46%"]');
  await home.setViewportSize({ width: 806, height: 690 });
  for (let i = 0; i < 4; i++) {
    await home.locator(".os-x").press("ArrowRight");
    await home.waitForSelector('.os-stage[style*="' + (58 + i * 4) + '%"]');
    await home.locator(".os-y").press("ArrowLeft");
    await home.waitForSelector('.os-stage[style*="' + (42 - i * 4) + '%"]');
  }
  const widths = await home
    .locator("[data-web]")
    .evaluateAll((nodes) =>
      nodes.map((el) => el.getBoundingClientRect().width),
    );
  assert(
    widths.every((w) => w >= 100),
    "menor coluna abaixo do limite do WebView2: " + widths.join(", "),
  );
  assert.equal((await tileSet(talk)).length, 3);
  await home.locator(".os-y").dblclick();
  await home.locator(".os-x").dblclick();
  await home.setViewportSize({ width: 1420, height: 840 });
  await button("Editar apps").click();
  await home.getByRole("checkbox", { name: "Instagram" }).click();
  await home.getByRole("checkbox", { name: "Telegram" }).click();
  await button("Salvar e abrir").click();
  const updated = await tileSet([talk[0], talk[2], "web.telegram.org"]);
  assert.equal(updated[0].id, initial[0].id);
  assert.equal(updated[1].id, initial[2].id);
  assert(
    (await log()).some(
      (m) => m.op === "trimGrid" && !m.keep.includes(initial[1].id),
    ),
  );
  await select("Trabalho");
  await home.getByLabel("Nova tarefa").waitFor();
  await select("Cinema");
  const film = ["www.netflix.com", "www.primevideo.com", "www.crunchyroll.com"];
  await tileSet(film);
  for (const width of [
    1440, 1090, 997, 901, 840, 800, 714, 655, 580, 519, 436, 367, 320,
  ])
    await checkFit(width, 715);
  await checkFit(1420, 840);
  await button("Editar sites").click();
  await home.evaluate(() => document.fonts.ready.then(() => true));
  await home.mouse.move(4, 4);
  await home.screenshot({
    path: "artifacts/espacos-editar-cinema.png",
    animations: "disabled",
  });
  await home.getByRole("checkbox", { name: "Disney+" }).click();
  await home.getByRole("checkbox", { name: "HBO Max" }).click();
  await home.getByRole("alert").filter({ hasText: "quatro" }).waitFor();
  await home.getByRole("checkbox", { name: "Disney+" }).click();
  await home
    .getByLabel("Adicionar site", { exact: true })
    .fill("https://series.orla.test/?chave=teste");
  await button("Adicionar à seleção").click();
  await home.getByRole("alert").filter({ hasText: "HTTPS" }).waitFor();
  await home
    .getByLabel("Adicionar site", { exact: true })
    .fill("series.orla.test/anime");
  await button("Adicionar à seleção").click();
  await button("Salvar e abrir").click();
  await tileSet([...film, "series.orla.test"]);
  await home.getByTitle("Maximizar página").first().click();
  await tileSet([film[0]]);
  await home.getByTitle("Restaurar divisão").click();
  await tileSet([...film, "series.orla.test"]);
  await select("Gaming");
  assert.equal(
    await home
      .getByRole("switch", { name: "Modo Gaming" })
      .getAttribute("aria-checked"),
    "true",
  );
  await select("Estudos");
  await home.locator(".os-journal textarea:enabled").waitFor();
  assert.equal(
    await home
      .getByRole("switch", { name: "Modo Economia" })
      .getAttribute("aria-checked"),
    "true",
  );
  await select("Cinema");
  await tileSet([...film, "series.orla.test"]);
  await button("Espaços de trabalho").click();
  assert.deepEqual(await snapshot(), original);
  await button("Voltar à aba").click();
  await waitActive(first);
  assert.equal(
    await draft.locator("textarea").inputValue(),
    "Meu texto ainda não enviado",
  );
  assert.deepEqual(
    await draft.evaluate(() => ({ y: scrollY, t: performance.timeOrigin })),
    before,
  );
  assert.deepEqual(await snapshot(), original);
  console.log(
    "OK cinco modos, escolha de apps e sites, grade adaptável, mesma aba, rolagem e rascunho.",
  );
  const more = await ctx.newPage();
  await more.goto("https://estante.orla.test/");
  const second = await activeId();
  await railButton(more, "Espaços de trabalho");
  await waitActive(board);
  await home.locator(".os-return:enabled").waitFor();
  await select("Conversa");
  await tileSet([talk[0], talk[2], "web.telegram.org"]);
  await button("Voltar à aba").click();
  await waitActive(second);
  await railButton(more, "Espaços de trabalho");
  await waitActive(board);
  await more.close();
  await home.locator(".os-return:disabled").waitFor();
  assert.equal(await activeId(), board);
  assert.equal(ctx.pages().length, 2);
  const moved = await ctx.newPage();
  await moved.goto("https://cinema.orla.test/");
  const movedId = await activeId();
  await railButton(moved, "Espaços de trabalho");
  await waitActive(board);
  await home.locator(".os-return:enabled").waitFor();
  await home.evaluate(
    async (tabId) =>
      chrome.windows.create({ tabId, focused: false }).then(() => true),
    movedId,
  );
  await home.locator(".os-return:disabled").waitFor();
  await moved.close();
  await home.bringToFront();
  assert.equal(await activeId(), board);
  const stored = await home.evaluate(async (prefix) => {
    const local = await chrome.storage.local.get(null);
    return [
      Object.keys(local).some((k) => k.startsWith(prefix)),
      JSON.stringify(local["orla.spaces.v1"]).includes("chave=teste"),
    ];
  }, previous);
  assert.deepEqual(stored, [false, false]);
  console.log(
    "OK troca de origem, fechamento e mudança de janela sem ativar outra aba.",
  );
  await select("Cinema");
  await button("Editar sites").click();
  await button("Usar padrão").click();
  await button("Salvar e abrir").click();
  await tileSet(film);
  await select("Conversa");
  await button("Editar apps").click();
  await button("Usar padrão").click();
  await button("Salvar e abrir").click();
  await tileSet(talk);
  await home.reload();
  await home.locator(".os-return:disabled").waitFor();
  await tileSet(talk);
  await select("Cinema");
  await tileSet(film);
  console.log(
    "OK restauração dos padrões e recarregamento sem criar abas de serviços.",
  );
  await select("Trabalho");
  await home.close();
  await draft.bringToFront();
  const created = ctx.waitForEvent("page");
  await railButton(draft, "Espaços de trabalho");
  const board2 = await created;
  await board2.locator(".os-return:enabled").waitFor();
  assert.equal(ctx.pages().length, 2);
  await board2
    .getByRole("button", { name: "Voltar à aba", exact: true })
    .click();
  await draft.waitForFunction(() => !document.hidden);
  assert.equal(
    await draft.locator("textarea").inputValue(),
    "Meu texto ainda não enviado",
  );
  assert.equal(await draft.evaluate(() => performance.timeOrigin), before.t);
  await railButton(draft, "Espaços de trabalho");
  await board2.waitForFunction(() => !document.hidden);
  await board2.getByRole("button", { name: "Início", exact: true }).click();
  await board2.locator(".home-canvas").waitFor();
  assert.equal(
    await board2.evaluate(
      async (prefix) =>
        Object.keys(await chrome.storage.session.get(null)).some((k) =>
          k.startsWith(prefix),
        ),
      previous,
    ),
    false,
  );
  assert.equal(ctx.pages().length, 2);
  console.log(
    "OK sem nova guia disponível, a grade usa uma única aba e libera a referência ao sair.",
  );
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(
    "Sessão de teste",
    await home
      .evaluate(async () => {
        const w = await chrome.windows.getCurrent({ populate: true });
        const target = "orla.spaceReturn:" + w.id;
        return {
          tabs: w.tabs.map(({ id, url, active }) => [id, url, active]),
          point: (await chrome.storage.session.get(target))[target],
          title: document.title,
          back: document.querySelector(".os-return")?.title,
          notice: document.querySelector('[role="alert"]')?.textContent,
        };
      })
      .catch(() => null),
    errors,
  );
  await home
    .screenshot({ path: "artifacts/unified-failure.png", timeout: 2500 })
    .catch(() => {});
  throw error;
} finally {
  await close();
}
