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
    page.evaluate(async () => chrome.tabs.query({ currentWindow: true }));
  // Apps now use a native child. Editing or inspecting their origins must
  // not create, pin or navigate tabs. Interaction with the integrated app
  // is exercised by panes.mjs and windows-integrated.mjs.
  const before = await state();
  const survey = await page.evaluate(async () => {
    const [alpha] = await dock.getApps();
    const pages = [
      { url: "https://alpha.orla.test/inbox/4" },
      { url: "https://independente.orla.test/notes/120?a=b#draft" },
      { url: "https://ideias.orla.test/pasta", active: true },
      { url: "https://independente.orla.test/notes/331" },
      { url: "https://privado.orla.test/", incognito: true },
      { url: "chrome://settings/" },
      { url: "http://inseguro.orla.test/" },
    ];
    return {
      known: dock.match(alpha, pages[0]),
      distinct: dock.match(alpha, pages[1]),
      suggested: dock.appOrigins(pages, await dock.getApps()),
    };
  });
  assert.equal(survey.known, true);
  assert.equal(survey.distinct, false);
  assert.deepEqual(survey.suggested, [
    { host: "ideias.orla.test", url: "https://ideias.orla.test/" },
    { host: "independente.orla.test", url: "https://independente.orla.test/" },
  ]);
  assert.deepEqual(
    before.map((t) => t.id),
    [primary],
  );
  assert.equal(requested.length, 0);
  pass(
    "Sugestões de apps limitadas à origem HTTPS, sem consultas nem endereços privados",
  );
  const invalid = await page.evaluate(async () => {
    const apps = await dock.getApps();
    const rejected = [];
    for (const extra of [
      { ...apps[0], id: "outro" },
      { ...apps[0], url: "https://outro.orla.test/" },
      { ...apps[0], id: "whatsapp", url: "https://outro.orla.test/" },
      { ...apps[0], id: "incorreto", url: "http://inseguro.orla.test/" },
    ]) {
      try {
        await dock.saveApps([...apps, extra]);
        rejected.push(false);
      } catch {
        rejected.push(true);
      }
    }
    return {
      rejected,
      unchanged: JSON.stringify(await dock.getApps()) === JSON.stringify(apps),
    };
  });
  assert.deepEqual(invalid, {
    rejected: [true, true, true, true],
    unchanged: true,
  });
  assert.deepEqual(
    (await state()).map((t) => [t.id, t.url, t.pinned]),
    before.map((t) => [t.id, t.url, t.pinned]),
  );
  pass("Entradas inválidas e duplicadas preservam a barra e as abas");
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
  assert.equal(requested.length, 0);
  assert.deepEqual(
    (await state()).map((t) => t.id),
    [primary],
  );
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
