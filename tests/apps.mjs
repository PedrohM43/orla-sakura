// Test a temporary extension using the actual apps module. The service URLs
// below are reserved test names and are fulfilled entirely inside Playwright.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { browser, flags, origin } from "./browser.mjs";

const working = fs.mkdtempSync(path.join(os.tmpdir(), "orla-dock-"));
const report = { checks: [] };
const pass = (text) => {
  console.log("OK", text);
  report.checks.push(text);
};
const index = flags.findIndex((x) => x.startsWith("--load-extension="));
const old = flags[index];
let ctx;
try {
  const { key } = JSON.parse(
    fs.readFileSync("extensions/identity.json", "utf8"),
  );
  const manifest = {
    manifest_version: 3,
    name: "Orla · dock test",
    version: "1.0",
    key,
    permissions: ["storage", "tabs"],
    chrome_url_overrides: { newtab: "index.html" },
  };
  fs.writeFileSync(
    path.join(working, "manifest.json"),
    JSON.stringify(manifest),
  );
  fs.writeFileSync(
    path.join(working, "index.html"),
    "<!doctype html><meta charset=utf-8><title>Orla</title><script src='apps.js'></script>",
  );
  await build({
    entryPoints: ["core/apps.ts"],
    outfile: path.join(working, "apps.js"),
    format: "iife",
    bundle: true,
    globalName: "dock",
    target: "es2023",
  });
  assert.notEqual(index, -1);
  flags[index] = "--load-extension=" + working;
  const session = await browser({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  ctx = session.ctx;
  report.version = ctx.browser().version();
  const page = session.page;
  const requested = [];
  await ctx.route(/^https?:\/\//, (route) => {
    const url = new URL(route.request().url());
    requested.push(url.hostname);
    if (!url.hostname.endsWith(".orla.test")) return route.abort();
    return route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><input aria-label='Rascunho'>",
    });
  });
  await page.waitForURL(origin + "index.html");
  await page.waitForFunction(() => !!window.dock);
  const primary = await page.evaluate(async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    const apps = ["alpha", "beta", "gamma"].map((name) =>
      dock.makeApp(name, name + ".orla.test"),
    );
    await dock.saveApps(apps);
    return tab.id;
  });
  assert.equal(requested.length, 0);
  const state = () =>
    page.evaluate(async () => ({
      pane: await dock.getAppPane(),
      tabs: (await chrome.tabs.query({ currentWindow: true })).map((t) => ({
        id: t.id,
        active: t.active,
        pair: t.splitViewId,
        index: t.index,
        pinned: t.pinned,
      })),
    }));
  const open = (idx, mode = "side") =>
    page.evaluate(
      async ([idx, mode]) => {
        const list = await dock.getApps();
        return (await dock.openApp(list[idx], mode)).id;
      },
      [idx, mode],
    );
  const close = () => page.evaluate(() => dock.closeAppPane());
  const activate = (id) =>
    page.evaluate((id) => chrome.tabs.update(id, { active: true }), id);
  const [a, aAgain, first] = await Promise.all([
    open(0),
    open(0),
    ctx.waitForEvent("page", { timeout: 60000 }),
  ]);
  assert.equal(a, aAgain);
  let s = await state();
  assert.equal(s.tabs.length, 2);
  assert.equal(s.pane?.appTabId, a, JSON.stringify(s));
  assert.equal(s.pane?.mainTabId, primary);
  assert.equal(s.tabs[0].id, a);
  assert.equal(s.tabs[0].pair, s.tabs[1].pair);
  pass(
    "Abertura sem pré-carga, painel à esquerda e cliques simultâneos sem duplicação",
  );
  // Reproduce a transient tab state observed on a loaded test machine.
  // Keep the actual native split and tab IDs. Only delay visibility of URLs.
  const openBeforeCommit = (tab, nth) =>
    page.evaluate(
      async ([id, nth]) => {
        const list = await dock.getApps();
        const original = chrome.tabs.query;
        chrome.tabs.query = async (query) =>
          (await original.call(chrome.tabs, query)).map((t) =>
            t.id === id
              ? { ...t, status: "loading", url: "", pendingUrl: undefined }
              : t,
          );
        try {
          return (await dock.openApp(list[nth])).id;
        } finally {
          chrome.tabs.query = original;
        }
      },
      [tab, nth],
    );
  assert.equal(await openBeforeCommit(a, 0), a);
  assert.equal((await state()).tabs.length, 2);
  pass("Uma URL ainda pendente na divisão recém-criada não duplica o app");
  first.setDefaultTimeout(60000);
  await first.getByLabel("Rascunho").fill("preservar");
  await first.evaluate(() => history.pushState({}, "", "/inbox/thread/123"));
  assert.equal(await open(0), a);
  await activate(a);
  const b = await open(1);
  s = await state();
  assert.equal(s.tabs.length, 3);
  assert.equal(s.pane?.mainTabId, primary, JSON.stringify(s));
  assert.equal(s.pane?.appTabId, b);
  assert.equal(await open(0), a);
  assert.equal((await state()).tabs.length, 3);
  assert.equal(await first.getByLabel("Rascunho").inputValue(), "preservar");
  pass("Troca de aplicativos mantém a página principal e o rascunho anterior");
  await activate(a);
  assert.equal(await close(), true);
  assert.equal(await close(), false);
  s = await state();
  assert.equal(s.pane, null);
  assert.equal(s.tabs.find((t) => t.active).id, primary);
  assert.equal(await open(0, "tab"), a);
  assert.equal((await state()).tabs.length, 3);
  pass(
    "Fechar o painel desfaz só a divisão e o modo aba reutiliza o aplicativo",
  );
  await activate(primary);
  await open(0);
  const owned = (await state()).pane;
  const personal = await page.evaluate(async (p) => {
    await chrome.tabs.unsplit(p.splitViewId);
    return chrome.tabs.createSplit([p.appTabId, p.mainTabId]);
  }, owned);
  assert.equal(await close(), false);
  const c = await open(2);
  s = await state();
  assert.equal(s.pane, null);
  assert.equal(s.tabs.filter((t) => t.pair === personal).length, 2);
  assert.equal(s.tabs.find((t) => t.active).id, c);
  pass("Uma divisão feita pelo usuário com as mesmas abas é preservada");
  await page.evaluate((id) => chrome.tabs.unsplit(id), personal);
  await page.evaluate(
    (id) => chrome.tabs.update(id, { pinned: true, active: true }),
    primary,
  );
  assert.equal(await openBeforeCommit(b, 1), b);
  assert.equal((await state()).tabs.length, 4);
  s = await state();
  assert.equal(s.tabs.find((t) => t.id === primary).pinned, true);
  assert.equal(s.pane, null);
  await page.evaluate(
    (id) => chrome.tabs.update(id, { pinned: false, active: true }),
    primary,
  );
  pass(
    "A aba principal fixada é preservada em vez de ser movida para uma divisão incompatível",
  );
  await page.evaluate(async () => {
    chrome.tabs.createSplit = async () => {
      throw Error("Split denied by test");
    };
  });
  await activate(primary);
  assert.equal(await open(1), b);
  s = await state();
  assert.equal(s.pane, null);
  assert.equal(s.tabs.length, 4);
  assert.equal(s.tabs.find((t) => t.active).id, b);
  await activate(primary);
  const delta = await page.evaluate(async () => {
    const app = dock.makeApp("Quarto", "delta.orla.test");
    return (await dock.openApp(app)).id;
  });
  s = await state();
  assert.equal(s.tabs.find((t) => t.active).id, delta);
  assert.equal(s.tabs.length, 5);
  pass("Quando a divisão falha, o app abre em aba normal sem duplicação");
  const other = await ctx.newPage();
  await other.goto(origin + "index.html");
  assert.equal(
    await other.evaluate(() => typeof window.dock?.saveApps),
    "function",
  );
  const edit = (src, name) =>
    src.evaluate(async (name) => {
      const app = dock.makeApp(name, name + ".orla.test");
      await dock.saveApps((current) => [...current, app]);
    }, name);
  await Promise.all([edit(page, "omega"), edit(other, "theta")]);
  const names = (src) =>
    src.evaluate(async () => (await dock.getApps()).map((item) => item.name));
  assert.deepEqual((await names(page)).sort(), [
    "alpha",
    "beta",
    "gamma",
    "omega",
    "theta",
  ]);
  assert.deepEqual(await names(page), await names(other));
  const reorder = await page.evaluate(async () => {
    const [alpha, beta] = await dock.getApps();
    return { alpha: alpha.id, beta: beta.id };
  });
  await Promise.all([
    page.evaluate(
      (id) => dock.saveApps((list) => list.filter((app) => app.id !== id)),
      reorder.alpha,
    ),
    other.evaluate((id) => dock.saveApps(dock.moveApp(id, 1)), reorder.beta),
  ]);
  const after = await names(page);
  assert.deepEqual(after.slice(0, 2), ["gamma", "beta"]);
  assert.equal(after.length, 4);
  assert.deepEqual(after, await names(other));
  await other.close();
  pass("Duas abas adicionam, removem e reordenam os apps sem perder edições");
  assert(requested.every((host) => host.endsWith(".orla.test")));
  report.ok = true;
} finally {
  await ctx?.close();
  flags[index] = old;
  fs.rmSync(working, {
    force: true,
    recursive: true,
    maxRetries: 8,
    retryDelay: 250,
  });
  if (process.argv.includes("--report"))
    fs.writeFileSync("artifacts/apps.json", JSON.stringify(report, null, 2));
}
