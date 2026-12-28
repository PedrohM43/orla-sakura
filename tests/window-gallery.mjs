// Screenshots of the running browser with two local example pages.
// All URLs are reserved for testing. All web requests stay inside Playwright.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { browser, ext, origin } from "./browser.mjs";
import { until } from "./until.mjs";
import { story, list } from "./article.mjs";

assert.equal(process.platform, "linux");
assert(process.env.ORLA_ENGINE);
const display = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
assert(display, "Use an isolated Xvfb");
const owner = fs.readFileSync("/tmp/.X" + display + "-lock", "utf8").trim();
assert.equal(
  fs.readFileSync("/proc/" + owner + "/comm", "utf8").trim(),
  "Xvfb",
);
assert.equal(fs.statSync("/proc/" + owner).uid, process.getuid());
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-side-window-"));
const native = process.argv.includes("--native");
const pages = new Map([
  ["leitura.orla.test", story],
  ["estante.orla.test", list],
]);
const coast = fs.readFileSync(path.join(ext, "coast.png"));
let ctx;
const report = {
  native,
  syntheticPages: [...pages.keys()],
  views: [],
  ok: false,
};
const side = origin + "panel.html";
try {
  fs.mkdirSync(path.join(root, "Default"));
  fs.copyFileSync(
    "core/preferences.json",
    path.join(root, "Default", "Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(root, "Local State"));
  const session = await browser({
    root,
    headed: true,
    args: [
      "--window-size=1480,920",
      "--window-position=0,0",
      "--force-device-scale-factor=1",
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
  });
  ctx = session.ctx;
  // Use a fresh new tab like a user opening the app editor from an article.
  // Chromium attaches its test-process diagnostics to the startup tab.
  const home = await ctx.newPage();
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html");
  await session.page.close();
  report.version = ctx.browser().version();
  const shot = async (name) => {
    await home.waitForTimeout(1100);
    execFileSync("python3", ["tests/window-shot.py", root, name], {
      stdio: "inherit",
      timeout: 23000,
    });
    report.views.push(name);
  };
  await ctx.route(/^https?:\/\//, (route) => {
    const u = new URL(route.request().url());
    if (!pages.has(u.hostname)) return route.abort();
    if (u.pathname === "/costa.png")
      return route.fulfill({ body: coast, contentType: "image/png" });
    return route.fulfill({
      body: pages.get(u.hostname),
      contentType: "text/html; charset=utf-8",
    });
  });
  const button = (name) =>
    home.getByRole("button", { name, exact: true }).first();
  await home.waitForURL(origin + "index.html");
  await until(
    home,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const reader = await ctx.newPage();
  await reader.goto("https://estante.orla.test/leituras?categoria=cronicas");
  await reader.bringToFront();
  await reader.waitForTimeout(800);
  await home.bringToFront();
  await button("Adicionar aplicativo").click();
  await home
    .getByLabel("Usar site aberto")
    .selectOption({ label: "estante.orla.test" });
  assert.equal(
    await home.getByLabel("Endereço HTTPS", { exact: true }).inputValue(),
    "https://estante.orla.test/",
  );
  await home.getByLabel("Nome do app", { exact: true }).fill("Minha estante");
  if (!native) await shot("aplicativos");
  await button("Adicionar à barra").click();
  await home.getByTitle("Retirar Minha estante").waitFor();
  await button("Fechar").click();
  await reader.close();
  const article = await ctx.newPage();
  await article.goto("https://leitura.orla.test/");
  await article.bringToFront();
  await article.evaluate(() => document.querySelector("img").decode());
  const width = await home.evaluate(() => innerWidth);
  await article.waitForTimeout(900);
  if (native) {
    await article.waitForFunction(
      (w) => Math.abs(innerWidth - w + 64) <= 2,
      width,
    );
    await shot("nativa");
  }
  execFileSync("xdotool", ["key", "--clearmodifiers", "alt+shift+m"], {
    timeout: 12000,
  });
  const inside = async (s) => {
    await until(
      home,
      ({ url, s }) =>
        !!chrome.extension
          .getViews()
          .find((v) => v.location.href === url)
          ?.document.querySelector(s),
      { url: side, s },
    );
  };
  const click = async (s) => {
    await inside(s);
    await home.evaluate(
      ({ url, s }) =>
        chrome.extension
          .getViews()
          .find((v) => v.location.href === url)
          .document.querySelector(s)
          .click(),
      { url: side, s },
    );
  };
  await inside(".muse-composer");
  await article.waitForFunction((w) => innerWidth < w - 200, width);
  await shot("leitura");
  await click(".muse-suggestion");
  await until(
    home,
    (url) =>
      chrome.extension
        .getViews()
        .find((v) => v.location.href === url)
        ?.document.querySelector(".muse-draft")
        ?.value.includes("estrelas"),
    side,
  );
  await shot("previa");
  await click(".muse-close");
  const custom = await home.evaluate(
    async () =>
      (await chrome.storage.local.get("apps")).apps.find(
        (app) => app.name === "Minha estante",
      )?.id,
  );
  assert(custom && /^[a-z0-9_-]+$/i.test(custom));
  await click('[data-app="' + custom + '"]');
  await until(home, async () => {
    const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(
      (t) => t.splitViewId >= 0,
    );
    return (
      tabs.length === 2 &&
      tabs[0].url === "https://estante.orla.test/" &&
      tabs[1].url === "https://leitura.orla.test/" &&
      tabs.every((t) => t.status === "complete")
    );
  });
  await inside('[aria-label="Encerrar divisão do app"]');
  await shot("divisao");
  await click('[aria-label="Encerrar divisão do app"]');
  report.ok = true;
} finally {
  await ctx?.close();
  fs.rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 500,
  });
  fs.writeFileSync(
    "artifacts/gallery.json",
    JSON.stringify(report, null, 2) + "\n",
  );
}
