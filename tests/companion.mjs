// Run against an empty profile. No real chat is sent and no credentials are used.
import assert from "node:assert/strict";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { browser, origin } from "./browser.mjs";
const catalog = [
  ["muse", "Muse", "muse.ai"],
  ["ai-chatgpt", "ChatGPT", "chatgpt.com"],
  ["ai-gemini", "Gemini", "gemini.google.com"],
  ["ai-claude", "Claude", "claude.ai"],
  ["ai-copilot", "Copilot", "copilot.microsoft.com"],
];
const photo = fileURLToPath(new URL("../assets/solar.png", import.meta.url));
export async function enableCompanion(p) {
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).last().click();
  await click("Editar tema");
  await click("Meu Muse");
  const toggle = p.getByRole("switch", {
    name: "Mostrar mascote",
    exact: true,
  });
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  assert.equal(await p.locator(".friend-face, .friend-anchor").count(), 0);
  await toggle.click();
  await click("Salvar");
  await p.locator('.friend-face [data-mascot="nox"]').waitFor();
}

export async function exerciseCompanion(
  ctx,
  p,
  { onShot = () => {}, visitPanels = false } = {},
) {
  const prefsPage = () => p.locator("dialog[open] .friend-editor");
  const field = (name) => p.getByLabel(name, { exact: true }).last();
  const button = (name) => p.getByRole("button", { name, exact: true }).last();
  const click = (name) => button(name).click();
  const picture = p.locator(".friend-face img");
  const art = p.locator(".friend-face .mascot-art");
  const toggle = (name) =>
    prefsPage().getByRole("switch", { name, exact: true }).click();
  const picker = () => p.locator("input[aria-label='Arquivo do mascote']");
  const provider = () => field("IA do mascote");
  const errors = [],
    checks = [];
  const check = (name) => {
    checks.push(name);
    console.log("OK", name);
  };
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("Content Security Policy"))
      errors.push("CSP");
  });
  const saved = await p.evaluate(async () =>
    JSON.stringify((await chrome.storage.local.get("apps")).apps ?? []),
  );
  const open = async () => {
    await click("Personalizar Meu Muse");
    await prefsPage().waitFor();
  };
  const save = async () => {
    await click("Salvar");
    await prefsPage().waitFor({ state: "hidden" });
    await p.waitForTimeout(190);
  };
  const close = async () => {
    await p.locator("dialog[open] button[aria-label='Fechar']").last().click();
  };
  const photoReady = () =>
    p.waitForFunction(() => {
      const img = document.querySelector(".friend-face img");
      return (
        img?.src.startsWith("blob:") && img.complete && img.naturalWidth > 0
      );
    });
  await enableCompanion(p);
  check("Mascote desligado no primeiro acesso, ativação pelo editor de tema");
  const held = await ctx.newPage();
  await held.goto(origin + "index.html");
  await held.locator(".friend-face").waitFor();
  await p.bringToFront();
  try {
    await art.waitFor();
    assert.equal(await art.getAttribute("data-mascot"), "nox");
    assert.equal(await p.locator(".friend-hello b").textContent(), "Nox");
    assert.equal(
      await p.locator(".friend-face").getAttribute("aria-label"),
      "Abrir Muse.ai no painel",
    );
    assert.equal(await p.locator(".orla-drawer .drawer-name").count(), 0);
    await open();
    assert.equal(await p.locator(".mascot-picker button").count(), 6);
    for (const pet of ["Lume", "Kitsu", "Sora", "Mochi", "Byte", "Nox"]) {
      await click(pet);
      assert.equal(await field("Nome do mascote").inputValue(), pet);
      assert.equal(
        await p.locator(".mascot-picker [aria-pressed=true]").innerText(),
        pet,
      );
      assert.equal(
        await p
          .locator(".friend-preview .mascot-art")
          .getAttribute("data-mascot"),
        pet.toLowerCase(),
      );
    }
    check("Seis personagens no seletor, Nox e Muse.ai por padrão");
    assert.equal(await provider().inputValue(), "muse");
    assert.equal(
      await p.locator(".friend-editor input[type=password]").count(),
      0,
    );
    await picker().setInputFiles({
      name: "mascote.png",
      mimeType: "image/png",
      buffer: Buffer.from("not an image"),
    });
    await prefsPage().getByRole("alert").waitFor();
    assert.equal(
      await p
        .locator(".friend-preview .mascot-art")
        .getAttribute("data-mascot"),
      "nox",
    );
    await picker().setInputFiles({
      name: "avatar.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from("<svg></svg>"),
    });
    await prefsPage()
      .getByText(/Escolha um PNG/)
      .waitFor();
    await picker().setInputFiles(photo);
    await p.waitForSelector(".friend-preview img[src^='blob:']");
    await field("Nome do mascote").fill("Lua");
    await field("Como te chamar").fill("King");
    await provider().selectOption("ai-chatgpt");
    await prefsPage().getByRole("switch", { name: "Recorte circular" }).click();
    await save();
    await photoReady();
    await held.waitForFunction(
      () => document.querySelector(".friend-hello b")?.textContent === "Lua",
    );
    assert.ok(
      (await held.locator(".friend-face img").getAttribute("src")).startsWith(
        "blob:",
      ),
    );
    assert.equal(
      await p.locator(".friend-face").getAttribute("data-round"),
      "true",
    );
    assert.match(
      await p.locator(".friend-hello strong").textContent(),
      /, King!/,
    );
    assert.ok(await picture.evaluate((img) => img.naturalWidth <= 1024));
    await p.reload();
    await photoReady();
    assert.equal(await p.locator(".friend-hello b").textContent(), "Lua");
    assert.equal(
      await p.locator(".friend-face").getAttribute("aria-label"),
      "Abrir ChatGPT no painel",
    );
    const state = await p.evaluate(async () =>
      JSON.stringify([
        await chrome.storage.local.get(),
        await chrome.storage.sync.get(),
      ]),
    );
    assert.ok(
      !state.includes("solar.png") &&
        !state.includes("data:image/") &&
        !state.includes("King"),
    );
    check(
      "Arquivo local, validação, recorte, sincronização entre abas e recarga",
    );
    await open();
    await click("Kitsu");
    await save();
    await p.locator('.friend-face [data-mascot="kitsu"]').waitFor();
    await held.locator('.friend-face [data-mascot="kitsu"]').waitFor();
    await open();
    assert.equal(await provider().inputValue(), "ai-chatgpt");
    assert.equal(await field("Nome do mascote").inputValue(), "Lua");
    await click("Minha imagem");
    await save();
    await photoReady();
    check("Alternar entre ilustração e foto sem apagar a foto, a IA e o nome");
    await open();
    await field("Nome do mascote").fill("Não salvar");
    await click("Remover minha imagem");
    await close();
    await photoReady();
    assert.equal(await p.locator(".friend-hello b").textContent(), "Lua");
    await open();
    await click("Remover minha imagem");
    await save();
    await art.waitFor();
    await open();
    assert.equal(await p.locator(".friend-photo").count(), 0);
    await click("Restaurar padrão");
    await save();
    await held.locator(".friend-face").waitFor({ state: "hidden" });
    await enableCompanion(p);
    await open();
    await field("Como te chamar").fill("King");
    await onShot("editar");
    await save();
    check("Cancelar edição, remover foto e restaurar padrão");
  } finally {
    await held.close();
    await p.bringToFront();
  }
  await onShot("inicio");
  await open();
  await prefsPage().locator("summary").click();
  const fileChoice = p.waitForEvent("filechooser");
  await click("Escolher imagem · Ao interagir");
  await (await fileChoice).setFiles(photo);
  await prefsPage().locator(".friend-expression img").waitFor();
  await save();
  await p.mouse.move(10, 10);
  await p.locator(".friend-face").hover();
  await photoReady();
  const first = await picture.getAttribute("src");
  await p.mouse.move(10, 10);
  await art.waitFor();
  await p.locator(".friend-face").hover();
  await photoReady();
  assert.equal(await picture.getAttribute("src"), first);
  await open();
  await prefsPage().locator("summary").click();
  await click("Remover imagem · Ao interagir");
  await save();
  await p.locator(".friend-face").hover();
  assert.equal(await art.getAttribute("data-mascot"), "nox");
  check("Expressão ao interagir, retorno à imagem principal e remoção");
  if (visitPanels) {
    for (const [id, name, host] of catalog) {
      await open();
      await provider().selectOption(id);
      await save();
      const before = ctx.pages().length;
      await p.locator(".friend-face").click();
      await button("Ajustar zoom de " + name).waitFor();
      const domain = await p
        .locator(".drawer-name small")
        .first()
        .textContent();
      assert.equal(domain, host);
      await p.waitForTimeout(320);
      assert.equal(ctx.pages().length, before);
      assert.equal(p.frames().length, 1);
      await click("Recolher aplicativo");
      await p.locator(".drawer-name").waitFor({ state: "hidden" });
      assert.equal(
        await p.evaluate(async () =>
          JSON.stringify((await chrome.storage.local.get("apps")).apps ?? []),
        ),
        saved,
      );
      check("Painel " + name + " sem aba ou atalho extra");
    }
    const invalid = await p.evaluate(async () =>
      chrome.runtime.sendMessage({
        cmd: "orla-pane",
        action: { type: "companion", id: "https://example.com/" },
      }),
    );
    assert.ok(invalid.error && !invalid.state);
  }
  await open();
  await click("Mini");
  await click("Direita");
  await save();
  assert.ok(
    await p
      .locator(".friend-scene[data-mini=true][data-direction=right]")
      .isVisible(),
  );
  await open();
  await click("Imersivo");
  await click("Esquerda");
  await save();
  await p.locator(".friend-atmosphere").waitFor();
  await open();
  await toggle("Mostrar mascote");
  await save();
  assert.equal(await p.locator(".friend-face, .friend-anchor").count(), 0);
  await p.reload();
  await p.locator(".home-canvas").waitFor();
  await click("Editar tema");
  await click("Meu Muse");
  await prefsPage().waitFor();
  assert.equal(
    await prefsPage()
      .getByRole("switch", { name: "Mostrar mascote" })
      .getAttribute("aria-checked"),
    "false",
  );
  await toggle("Mostrar mascote");
  assert.equal(await button("Imersivo").getAttribute("aria-pressed"), "true");
  await save();
  await art.waitFor();
  await open();
  await click("Restaurar padrão");
  await save();
  await enableCompanion(p);
  check("Mini, Imersivo, posição, ocultar e reativar pelo tema");
  assert.deepEqual(errors, []);
  assert.equal(ctx.pages().length, 1);
  return checks;
}
export async function responsiveCompanion(page) {
  for (const [width, height] of [
    [1920, 1000],
    [1366, 680],
    [1024, 768],
    [980, 580],
    [800, 540],
    [550, 760],
    [490, 570],
    [390, 460],
    [330, 390],
    [320, 650],
  ]) {
    await page.setViewportSize({ width, height });
    const issues = await page.evaluate(async () => {
      // Sample the first settled paint, even on a busy test machine.
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const problem = [];
      const face = document.querySelector(".friend-face");
      if (!face) return ["sem mascote"];
      const elements = document.querySelectorAll(
        ".friend-face,.friend-speech:not([inert]),.friend-pencil,.friend-pause",
      );
      for (const el of elements) {
        const r = el.getBoundingClientRect();
        if (
          !r.width ||
          r.left < 0 ||
          r.right > innerWidth ||
          r.top < 0 ||
          r.bottom > innerHeight
        )
          problem.push(el.className + " fora da janela");
        const hit = document.elementFromPoint(
          r.left + r.width / 2,
          r.top + r.height / 2,
        );
        if (!el.contains(hit))
          problem.push(el.className + " coberto por " + hit?.className);
        for (const reserved of document.querySelectorAll(
          "main .search, main .link,footer button:not(.friend-face)",
        )) {
          const box = reserved.getBoundingClientRect();
          if (
            box.width &&
            box.height &&
            r.left < box.right &&
            r.right > box.left &&
            r.top < box.bottom &&
            r.bottom > box.top
          )
            problem.push(el.className + " sobre " + reserved.className);
        }
      }
      return problem;
    });
    assert.deepEqual(
      issues,
      [],
      width + "x" + height + " " + issues.join(", "),
    );
  }
  console.log("OK tamanho e acesso aos controles do mascote em 10 janelas");
}
if (
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url
) {
  const { ctx, page } = await browser();
  try {
    await exerciseCompanion(ctx, page);
    await responsiveCompanion(page);
  } finally {
    await ctx.close();
  }
}
