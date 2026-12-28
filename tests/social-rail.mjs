// Verify that a public sign-in page can return to the same split without
// starting a second tab. The default test uses four local client-side routes.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { socialApps } from "../core/apps.ts";
import { engine, flags, origin } from "./browser.mjs";
import { until } from "./until.mjs";
import { digest, websiteInventory } from "./inventory.mjs";

const online = process.argv.includes("--online");
const output = online
  ? "artifacts/social-rail.json"
  : ".cache/social-rail.json";
const inventory = websiteInventory();
const apps = new Map([
  ["whatsapp", "https://web.whatsapp.com/"],
  ["instagram", "https://www.instagram.com/"],
  ["discord", "https://discord.com/app"],
  ["telegram", "https://web.telegram.org/"],
]);
for (const [id, url] of apps)
  assert.equal(socialApps.find((a) => a.id === id)?.url, url);
const report = {
  ...inventory,
  platform: process.platform,
  started: new Date().toISOString(),
  sourceSHA256: digest("tests/social-rail.mjs"),
  appsSHA256: digest("core/apps.ts"),
  online,
  observations: [],
  crashes: 0,
  ok: false,
};
if (online) {
  assert(!fs.existsSync(output), "Preserve the previous public run first");
  const evidence = JSON.parse(fs.readFileSync("artifacts/app-sites-run.json"));
  assert.equal(evidence.receiptSHA256, inventory.receiptSHA256);
  assert.equal(evidence.sourceSHA256, digest("tests/app-sites.mjs"));
  assert.equal(evidence.appsSHA256, report.appsSHA256);
  assert.equal(evidence.reportSHA256, digest("artifacts/app-sites.json"));
  report.sitesSHA256 = evidence.reportSHA256;
  const sites = JSON.parse(fs.readFileSync("artifacts/app-sites.json"));
  for (const url of apps.values()) {
    const v = sites.find((s) => s.host === new URL(url).host);
    assert(
      v?.http === 200 &&
        v.finalHost === v.host &&
        v.rendered &&
        v.login &&
        !v.error &&
        !v.compatibilityWarning &&
        !v.challenge,
      "Expected an available public login page",
    );
  }
}
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-social-"));
let ctx;
try {
  fs.mkdirSync(path.join(profile, "Default"));
  fs.copyFileSync(
    "core/preferences.json",
    path.join(profile, "Default/Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  ctx = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    chromiumSandbox: true,
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    viewport: null,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "--window-size=1536,960",
      ...(online ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND"]),
      "about:blank",
    ],
  });
  ctx.on("page", (p) => p.on("crash", () => report.crashes++));
  if (!online) {
    const links = new Set(apps.values());
    await ctx.route(/^https?:\/\//, (route) => {
      const url = route.request().url();
      if (!links.has(url) || !route.request().isNavigationRequest())
        return route.abort();
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><script>history.replaceState(null,'','/public-login')</script><main><button>Entrar</button></main>",
      });
    });
  }
  const home = ctx.pages()[0];
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html", { timeout: 60000 });
  await until(home, async () => {
    const prefs = await chrome.storage.local.get(["policyError", "prefs"]);
    const rules = await chrome.declarativeNetRequest.getEnabledRulesets();
    return (
      prefs.policyError === "" &&
      (prefs.prefs?.mode ?? "standard") === "standard" &&
      ["ads", "base", "privacy", "threat"].every((id) => rules.includes(id))
    );
  });
  const homeId = await home.evaluate(
    async () => (await chrome.tabs.getCurrent()).id,
  );
  assert(Number.isInteger(homeId));
  for (const [id, url] of apps) {
    const appOrigin = new URL(url).origin;
    const entry = {
      id,
      http: null,
      login: false,
      split: false,
      restored: false,
      reused: false,
    };
    report.observations.push(entry);
    const control = home.locator('[data-app="' + id + '"]');
    const pair = () =>
      until(
        home,
        async ({ homeId, appOrigin }) => {
          const tabs = await chrome.tabs.query({ currentWindow: true });
          if (
            tabs.length !== 2 ||
            tabs[0].index >= tabs[1].index ||
            tabs[1].id !== homeId ||
            !(tabs[0].splitViewId >= 0) ||
            tabs[0].splitViewId !== tabs[1].splitViewId ||
            !tabs[0].url?.startsWith(appOrigin + "/")
          )
            return false;
          return tabs[0].id;
        },
        { homeId, appOrigin },
        { timeout: 45000 },
      );
    const closePair = async (appId) => {
      await home
        .getByRole("button", { name: "Encerrar divisão do app", exact: true })
        .first()
        .click();
      await until(
        home,
        async ({ appId, homeId }) => {
          const tabs = await chrome.tabs.query({ currentWindow: true });
          return (
            tabs.length === 2 &&
            tabs.every((t) => !(t.splitViewId >= 0)) &&
            tabs.some((t) => t.id === appId) &&
            tabs.some((t) => t.id === homeId && t.active)
          );
        },
        { appId, homeId },
      );
    };
    const [page] = await Promise.all([
      ctx.waitForEvent("page", { timeout: 45000 }),
      control.click(),
    ]);
    await page.waitForURL((u) => u.origin === appOrigin, {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const appId = await pair();
    if (!online) assert.equal(new URL(page.url()).pathname, "/public-login");
    entry.split = true;
    // Select the left pane as a visitor would, without clicking inside any
    // sign-in flow. Verify the extension and the page agree on the focus.
    await page.bringToFront();
    await until(home, async (id) => (await chrome.tabs.get(id)).active, appId);
    entry.focused = await until(
      page,
      () => document.visibilityState === "visible" && document.hasFocus(),
    );
    // Only local predicates and a numeric status leave the renderer.
    // Keep observed navigation separate from login-page recognition.
    const deadline = performance.now() + 60000;
    do {
      const state = await page.evaluate((expected) => {
        if (location.origin !== expected) return null;
        const nav = performance.getEntriesByType("navigation")[0];
        const body = document.body?.innerText ?? "";
        const challenge =
          /access denied|checking your browser|verify (?:that )?you are human|acesso negado/i.test(
            body,
          );
        const unsupported =
          /unsupported browser|update your browser|browser (?:is )?not supported|atualize (?:o |seu )?navegador|navegador incompat[ií]vel/i.test(
            body,
          );
        const visible =
          performance.getEntriesByName("first-contentful-paint").length > 0;
        const login =
          !!document.querySelector(
            'input[type="password"],input[autocomplete="username"],input[autocomplete="tel"]',
          ) ||
          /\b(?:log ?in|sign ?in|entrar|iniciar sess[aã]o|fazer login|criar uma conta|create an account|link a device|link your account|conectar aparelho|conectar sua conta|qr code|c[oó]digo qr)\b/i.test(
            body,
          );
        return {
          http: nav?.responseStatus || null,
          painted: visible,
          login: visible && login && !challenge && !unsupported,
          unsupported,
          challenge,
        };
      }, appOrigin);
      assert(state, "Unexpected destination");
      Object.assign(entry, state);
      if (
        entry.challenge ||
        entry.unsupported ||
        entry.http >= 400 ||
        (entry.http && entry.login)
      )
        break;
      await delay(500);
    } while (performance.now() < deadline);
    console.log(
      id,
      "public page",
      entry.http,
      "painted",
      entry.painted,
      "login",
      entry.login,
      "challenge",
      entry.challenge,
      "unsupported",
      entry.unsupported,
    );
    await closePair(appId);
    entry.restored = !page.isClosed() && !home.isClosed();
    if (
      entry.http === 200 &&
      entry.painted &&
      !entry.challenge &&
      !entry.unsupported
    ) {
      await control.click();
      const same = await pair();
      entry.reused =
        same === appId && !page.isClosed() && ctx.pages().length === 2;
      await closePair(same);
    }
    console.log(id, entry.http, "login", entry.login, "same tab", entry.reused);
    await page.close();
    await until(
      home,
      async (id) => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        return tabs.length === 1 && tabs[0].id === id && tabs[0].active;
      },
      homeId,
    );
  }
  assert.equal(home.url(), origin + "index.html");
  await ctx.close();
  ctx = undefined;
  assert.deepEqual(websiteInventory(), inventory);
  report.ok =
    report.observations.every(
      (v) =>
        v.http === 200 &&
        v.painted &&
        !v.challenge &&
        v.login &&
        v.split &&
        v.restored &&
        v.reused,
    ) && report.crashes === 0;
  assert(
    report.ok,
    "Check HTTP responses, sign-in indicators and tab reuse separately",
  );
} finally {
  await ctx?.close().catch(() => {});
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 400,
  });
  fs.mkdirSync(path.dirname(output), { recursive: true });
  report.finished = new Date().toISOString();
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n", {
    flag: online ? "wx" : "w",
  });
}
