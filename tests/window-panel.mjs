// Exercise a real side panel from the browser shortcut on an isolated Xvfb.
// No credential, QR code, real service response or clipboard access is needed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { browser, origin } from "./browser.mjs";
import { until } from "./until.mjs";

assert.equal(process.platform, "linux");
const display = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
assert(display, "Requires a disposable Xvfb");
const xpid = fs.readFileSync("/tmp/.X" + display + "-lock", "utf8").trim();
assert.equal(fs.readFileSync("/proc/" + xpid + "/comm", "utf8").trim(), "Xvfb");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-side-window-"));
const report = { checks: [], ephemeral: true, externalSites: false };
let ctx;
function pass(message) {
  console.log("OK", message);
  report.checks.push(message);
}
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
      "--force-device-scale-factor=1",
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
  });
  ctx = session.ctx;
  const p = session.page;
  report.version = ctx.browser().version();
  await ctx.route(/^https?:\/\//, (route) => {
    const { hostname } = new URL(route.request().url());
    if (!["reader.orla.test", "web.whatsapp.com", "muse.ai"].includes(hostname))
      return route.abort();
    return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body: "<!doctype html><title>Página do teste</title><article><p>Ao anoitecer as primeiras estrelas apareceram junto ao farol. A maré baixa deixou a areia úmida e o barco permaneceu na praia.</p></article>",
    });
  });
  await p.waitForURL(origin + "index.html");
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const side = origin + "panel.html";
  const site = await ctx.newPage();
  await site.goto("https://reader.orla.test/");
  await site.bringToFront();
  report.side = await p.evaluate(
    async () => (await chrome.sidePanel.getLayout()).side,
  );
  assert.equal(report.side, "left");
  report.full = await site.evaluate(() => innerWidth);
  assert.equal(
    await p.evaluate(
      async (url) =>
        (await chrome.runtime.getContexts({ documentUrls: [url] })).length,
      side,
    ),
    0,
  );
  report.shortcut = await p.evaluate(
    async () =>
      (await chrome.commands.getAll()).find((c) => c.name === "panel")
        ?.shortcut,
  );
  assert.equal(report.shortcut, "Alt+Shift+O");
  await site.waitForTimeout(750);
  execFileSync("xdotool", ["key", "--clearmodifiers", "alt+shift+o"], {
    timeout: 8000,
  });
  await until(
    p,
    async (url) =>
      (
        await chrome.runtime.getContexts({
          documentUrls: [url],
          contextTypes: ["SIDE_PANEL"],
        })
      ).length === 1,
    side,
  );
  await site.waitForFunction((w) => innerWidth < w - 200, report.full);
  await site.waitForTimeout(650);
  report.withPanel = await site.evaluate(() => innerWidth);
  pass("Alt+Shift+O abre o painel nativo à esquerda sem cobrir o site");
  await until(
    p,
    (url) =>
      chrome.extension
        .getViews()
        .find((v) => v.location.href === url)
        ?.document.querySelectorAll(".social-button").length === 6,
    side,
  );
  const click = (selector) =>
    p.evaluate(
      ({ url, selector }) => {
        const view = chrome.extension
          .getViews()
          .find((v) => v.location.href === url);
        const button = view?.document.querySelector(selector);
        if (!button || button.disabled)
          throw Error("Botão ausente no painel " + selector);
        button.click();
      },
      { url: side, selector },
    );
  await click('[data-app="muse"]');
  await until(
    p,
    (url) =>
      !!chrome.extension
        .getViews()
        .find((v) => v.location.href === url)
        ?.document.querySelector(".muse-composer"),
    side,
  );
  await click(".muse-suggestion");
  await until(
    p,
    (url) =>
      chrome.extension
        .getViews()
        .find((v) => v.location.href === url)
        ?.document.querySelector(".muse-draft")
        ?.value.includes("estrelas"),
    side,
  );
  await click(".muse-close");
  pass(
    "O painel oferece seis apps e prepara o texto da aba ativa sem enviá-lo",
  );
  await click('[data-app="whatsapp"]');
  await until(p, async () => {
    const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(
      (t) => t.splitViewId >= 0,
    );
    return (
      tabs.length === 2 &&
      tabs[0].url === "https://web.whatsapp.com/" &&
      tabs[0].status === "complete" &&
      tabs[1].url === "https://reader.orla.test/"
    );
  });
  await until(
    p,
    (url) =>
      !!chrome.extension
        .getViews()
        .find((v) => v.location.href === url)
        ?.document.querySelector('[aria-label="Encerrar divisão do app"]'),
    side,
  );
  await click('[aria-label="Encerrar divisão do app"]');
  await until(
    p,
    async () =>
      !(await chrome.tabs.query({ currentWindow: true })).some(
        (t) => t.splitViewId >= 0,
      ),
  );
  assert.equal(
    await p.evaluate(
      async (url) =>
        (await chrome.runtime.getContexts({ documentUrls: [url] })).length,
      side,
    ),
    1,
  );
  assert.equal(
    await site.evaluate(
      () => document.querySelectorAll("iframe,webview").length,
    ),
    0,
  );
  pass("A troca de app preserva o painel e a página original na janela");
  const panelOpen = async (open) => {
    await until(
      p,
      async (open) => {
        const panels = await chrome.runtime.getContexts({
          contextTypes: ["SIDE_PANEL"],
          documentUrls: [chrome.runtime.getURL("panel.html")],
        });
        return panels.length === (open ? 1 : 0);
      },
      open,
    );
  };
  const closeNative = () =>
    p.evaluate(async () =>
      chrome.sidePanel.close({
        windowId: (await chrome.windows.getCurrent()).id,
      }),
    );
  const shortcut = async () => {
    await site.bringToFront();
    await site.waitForTimeout(370);
    execFileSync("xdotool", ["key", "--clearmodifiers", "alt+shift+m"], {
      timeout: 8000,
    });
    await panelOpen(true);
    await until(
      p,
      (url) =>
        !!chrome.extension
          .getViews()
          .find((v) => v.location.href === url)
          ?.document.querySelector(".muse-composer"),
      side,
    );
  };
  report.museShortcut = await p.evaluate(
    async () =>
      (await chrome.commands.getAll()).find((c) => c.name === "muse")?.shortcut,
  );
  assert.equal(report.museShortcut, "Alt+Shift+M");
  await shortcut();
  await click(".muse-close");
  await closeNative();
  await panelOpen(false);
  await shortcut();
  pass(
    "Alt+Shift+M abre o Muse na página ativa com o painel aberto ou fechado",
  );
  await p.bringToFront();
  await p.locator(".app-rail").waitFor({ state: "hidden", timeout: 8000 });
  await closeNative();
  await panelOpen(false);
  await p.locator(".app-rail").waitFor({ state: "visible", timeout: 8000 });
  await p
    .getByRole("button", { name: "Adicionar aplicativo", exact: true })
    .click();
  await p
    .getByRole("button", { name: "Manter barra ao navegar", exact: true })
    .click();
  await panelOpen(true);
  await p.locator(".app-rail").waitFor({ state: "hidden", timeout: 8000 });
  await p
    .locator(".home-canvas .search input")
    .waitFor({ state: "visible", timeout: 5000 });
  assert.equal(
    await p.locator(".home-canvas").evaluate((el) => el.inert),
    false,
  );
  await site.bringToFront();
  await site.waitForFunction((w) => innerWidth < w - 200, report.full);
  await panelOpen(true);
  pass(
    "A barra aberta pelo gerenciador acompanha a navegação sem duplicar ícones na nova aba",
  );
  await closeNative();
  report.ok = true;
} catch (e) {
  if (ctx) {
    const app = ctx.pages().find((p) => p.url().startsWith(origin));
    if (app)
      console.error(
        await app
          .evaluate(async () => ({
            page: location.pathname,
            win: (await chrome.windows.getCurrent()).id,
            panel: (
              await chrome.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] })
            ).map((x) => [x.windowId, x.documentUrl]),
            signals: Object.keys(await chrome.storage.session.get()).filter(
              (s) => s.startsWith("showMuse:"),
            ),
          }))
          .catch(() => null),
      );
  }
  throw e;
} finally {
  await ctx?.close();
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/window-panel.json",
    JSON.stringify(report, null, 2),
  );
  fs.rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 6,
    retryDelay: 400,
  });
}
