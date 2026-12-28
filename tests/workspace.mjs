// Real rail, real Chromium split. Everything the sites display is provided
// in memory and all tabs belong to a new, isolated profile.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { browser, origin, ext } from "./browser.mjs";
import { railButton, clickInPanel } from "./pane-controls.mjs";
import { story, list } from "./article.mjs";
import { until } from "./until.mjs";

export async function exerciseWorkspace(ctx, home, shot = async () => {}) {
  const shelf = "https://estante.orla.test/";
  const reader = "https://leitura.orla.test/";
  const notes = "https://notas.orla.test/";
  const pages = new Map([
    [shelf, list],
    [reader, story],
    [
      notes,
      '<!doctype html><meta charset="utf-8"><title>Notas de viagem</title><link rel="icon" href="data:,"><style>body{margin:0;background:#fff3eb;font:17px/1.4 Segoe UI;color:#292339}main{padding:38px}textarea{padding:12px;width:86%;height:180px;border:1px solid #9a84a1;border-radius:12px;font:inherit;background:#fffcfa}</style><main><h1>Notas de viagem</h1><textarea aria-label="Caderno"></textarea></main>',
    ],
  ]);
  const failed = [];
  const loads = [];
  await ctx.route(/^https?:\/\//, (route) => {
    const url = route.request().url();
    if (pages.has(url)) {
      loads.push(url);
      return route.fulfill({
        body: pages.get(url),
        contentType: "text/html; charset=utf-8",
      });
    }
    if ([shelf, reader].some((base) => url === base + "costa.png"))
      return route.fulfill({
        body: fs.readFileSync(path.join(ext, "coast.png")),
        contentType: "image/png",
      });
    failed.push(url);
    return route.abort();
  });
  const open = async (url) => {
    const tab = await ctx.newPage();
    tab.on("crash", () => failed.push("crash"));
    tab.on("pageerror", (e) => failed.push(e.message));
    await tab.goto(url);
    await railButton(tab, "Dividir páginas", false);
    return tab;
  };
  const written = "Encontrar o clube de leitura às 14h30.";
  const notebook = await open(notes);
  await notebook.getByLabel("Caderno").fill(written);
  const books = await open(shelf);
  const storyTab = await open(reader);
  const inventory = () =>
    home.evaluate(async () => {
      const wins = await chrome.windows.getAll({ populate: true });
      return wins.map((w) => [w.id, ...w.tabs.map((t) => t.id).sort()]);
    });
  const before = await inventory();
  assert.equal(before.length, 1);
  assert.equal(before[0].length, 5);
  const pair = (left, right, fixed) =>
    until(
      home,
      async ([left, right, fixed]) => {
        const all = await chrome.tabs.query({ currentWindow: true });
        const split = all
          .filter((t) => t.splitViewId >= 0)
          .sort((a, b) => a.index - b.index);
        if (!left) return split.length === 0;
        if (
          split.length !== 2 ||
          split[0].url !== left ||
          split[1].url !== right ||
          split[0].splitViewId !== split[1].splitViewId ||
          !split.some((t) => t.active)
        )
          return false;
        const key = "orla-split:" + split[0].windowId;
        const stored = (await chrome.storage.session.get(key))[key];
        return (
          stored?.[split[0].splitViewId] ===
          split.find((t) => t.url === fixed)?.id
        );
      },
      [left, right, fixed],
      { timeout: 8000 },
    ).catch(async (error) => {
      const observed = await home.evaluate(async () => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        const key = "orla-split:" + tabs[0].windowId;
        return {
          fixed: (await chrome.storage.session.get(key))[key],
          tabs: tabs.map(({ title, id, active, splitViewId }) => ({
            title,
            id,
            active,
            splitViewId,
          })),
        };
      });
      console.error(
        "Divisão esperada",
        { left, right, fixed },
        "observada",
        observed,
        failed,
      );
      throw error;
    });
  async function panel(tab) {
    const untilTime = performance.now() + 7000;
    while (performance.now() < untilTime) {
      const f = tab
        .frames()
        .find((f) => f.url().split("#")[0] === origin + "surface.html");
      if (
        f &&
        (await f
          .locator(".workspace-list")
          .isVisible()
          .catch(() => false))
      )
        return f;
      await wait(75);
    }
    for (const f of tab.frames()) {
      console.error(
        f.url().split("#")[0],
        (await f.locator("body").innerText({ timeout: 1400 })).slice(0, 300),
      );
    }
    console.error("erros", failed);
    throw Error("Painel de divisão ausente em " + (await tab.title()));
  }
  const row = async (tab, name) => {
    const frame = await panel(tab);
    await clickInPanel(
      frame
        .locator(".workspace-list .tabname")
        .and(frame.getByTitle(name, { exact: true })),
    );
  };
  const action = async (tab, name) =>
    clickInPanel((await panel(tab)).getByRole("button", { name, exact: true }));
  await railButton(storyTab, "Dividir páginas");
  await row(storyTab, "Dividir com a aba ativa · Minha estante");
  await pair(reader, shelf, reader);
  await action(storyTab, "Inverter páginas");
  await pair(shelf, reader, reader);
  await panel(books);
  await shot("divisao");
  await action(books, "Fixar página da esquerda");
  await pair(shelf, reader, shelf);
  await row(books, "Mostrar à direita · Notas de viagem");
  await pair(shelf, notes, shelf);
  assert.equal(await notebook.getByLabel("Caderno").inputValue(), written);
  await shot("troca");
  await row(books, "Mostrar à direita · A última travessia");
  await pair(shelf, reader, shelf);
  await railButton(books, "Mover barra para a direita");
  await panel(storyTab);
  await railButton(storyTab, "Mover barra para a esquerda");
  await panel(books);
  await action(books, "Desfazer divisão");
  await pair();
  assert.deepEqual(await inventory(), before);
  assert.deepEqual(loads, [notes, shelf, reader]);
  assert.deepEqual(failed, []);
  assert.equal(await notebook.getByLabel("Caderno").inputValue(), written);
  return {
    sites: loads.length,
    windows: before.length,
    tabs: before[0].length - 1,
    swaps: 2,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const { ctx, page } = await browser({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    await page.waitForURL(origin + "index.html");
    console.log(
      "Divisão, inversão, fixação, troca e desfazer",
      await exerciseWorkspace(ctx, page),
    );
  } finally {
    await ctx.close();
  }
}
