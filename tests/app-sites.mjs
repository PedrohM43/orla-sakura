// Explicit online check, separate from the offline application tests.
// No credentials, screenshots, storage exports, page contents or retries.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { digest, websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";
import { tmpdir } from "node:os";
import fs from "node:fs";
import path from "node:path";
import { socialApps } from "../core/apps.ts";
import { engine, flags, origin } from "./browser.mjs";

if (!process.argv.includes("--online")) {
  console.log(
    "Para visitar as páginas públicas, use node tests/app-sites.mjs --online.",
  );
  process.exit(0);
}

// Require the six published destinations. Do not read the user's dock or
// navigate to a URL supplied by a profile or a saved session.
const destinations = new Set([
  "https://web.whatsapp.com/",
  "https://www.instagram.com/",
  "https://discord.com/app",
  "https://x.com/",
  "https://web.telegram.org/",
  "https://muse.ai/",
]);
if (
  socialApps.length !== 6 ||
  !socialApps.every((app) => destinations.delete(app.url))
) {
  throw Error("Verifique os destinos da barra antes do ensaio online.");
}

const code = (error) =>
  String(error?.message).match(/net::ERR_[A-Z_0-9]+/)?.[0] ||
  (error?.name === "TimeoutError" ? "TIMEOUT" : "NAVIGATION_INCOMPLETE");

// All checks run in the renderer. Only booleans cross the browser boundary.
function signals() {
  const body = document.body?.innerText || "";
  const painted =
    performance.getEntriesByName("first-contentful-paint").length > 0;
  const login =
    !!document.querySelector(
      'input[type="password"],input[autocomplete="username"],input[autocomplete="tel"]',
    ) ||
    /\b(?:log ?in|sign ?in|entrar|iniciar sess[aã]o|fazer login|criar uma conta|create an account|link a device|conectar aparelho|qr code|c[oó]digo qr)\b/i.test(
      body,
    );
  const compatibilityWarning =
    /unsupported browser|browser (?:is )?(?:not supported|out of date)|update your browser|upgrade your browser|works with .{1,35}\d+\+|navegador.{0,24}(?:incompat[ií]vel|n[aã]o (?:tem suporte|[eé] (?:compat[ií]vel|suportado))|desatualizado)|atualize (?:o |seu )?navegador/i.test(
      body,
    );
  const challenge =
    /just a moment|verify (?:that )?you(?:'re| are) (?:a )?human|access denied|unusual traffic|security check|checking your browser|verifique se voc[eê] [eé] (?:um )?humano|acesso negado/i.test(
      body,
    );
  const rendered =
    painted &&
    (body.trim().length >= 15 || !!document.querySelector("button,input,main"));
  return { rendered, login, compatibilityWarning, challenge };
}

async function inspect(ctx, url) {
  const row = {
    host: new URL(url).hostname,
    finalHost: null,
    http: null,
    rendered: false,
    login: null,
    compatibilityWarning: null,
    challenge: null,
    error: null,
  };
  const page = await ctx.newPage();
  try {
    page.on("response", (response) => {
      const req = response.request();
      if (req.isNavigationRequest() && response.frame() === page.mainFrame()) {
        row.http = response.status();
        row.finalHost = new URL(response.url()).hostname;
      }
    });
    const response = await page.goto(url, {
      waitUntil: "commit",
      timeout: 35000,
    });
    if (!row.http && response) row.http = response.status();
    await page.waitForLoadState("domcontentloaded", { timeout: 25000 });
    await page.waitForTimeout(8000);
    Object.assign(row, await page.evaluate(signals));
    if (row.http >= 400) row.error = "HTTP_" + row.http;
    else if (!row.rendered) row.error = "RENDER_INCONCLUSIVE";
  } catch (error) {
    row.error = code(error);
  } finally {
    await page.close({ runBeforeUnload: false }).catch(() => {});
  }
  return row;
}

const installed = websiteInventory();
const started = new Date().toISOString();
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-app-sites-"));
const results = [];
let ctx;
try {
  fs.mkdirSync(path.join(profile, "Default"));
  fs.copyFileSync(
    "core/preferences.json",
    path.join(profile, "Default", "Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  // Use the launcher's flags and the actual dist extension. Only a temporary
  // profile, a headless window and the local control pipe are added.
  ctx = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    chromiumSandbox: true,
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "about:blank",
    ],
  });
  const home = ctx.pages()[0] || (await ctx.newPage());
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html", { timeout: 50000 });
  await until(
    home,
    async () => {
      const info = await chrome.storage.local.get(["policyError", "prefs"]);
      const rules = await chrome.declarativeNetRequest.getEnabledRulesets();
      return (
        info.policyError === "" &&
        (info.prefs?.mode ?? "standard") === "standard" &&
        ["ads", "base", "privacy", "threat"].every((id) => rules.includes(id))
      );
    },
    null,
    { timeout: 50000 },
  );
  fs.mkdirSync("artifacts", { recursive: true });
  for (const { url } of socialApps) {
    const row = await inspect(ctx, url);
    results.push(row);
    console.log(JSON.stringify(row));
  }
} finally {
  await ctx?.close().catch(() => {});
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 400,
  });
}
assert.deepEqual(websiteInventory(), installed);
assert.equal(results.length, 6);
const target = "artifacts/app-sites.json";
fs.writeFileSync(target, JSON.stringify(results, null, 2) + "\n");
const record = {
  ...installed,
  platform: process.platform,
  started,
  finished: new Date().toISOString(),
  sourceSHA256: digest("tests/app-sites.mjs"),
  appsSHA256: digest("core/apps.ts"),
  reportSHA256: digest(target),
};
fs.writeFileSync(
  "artifacts/app-sites-run.json",
  JSON.stringify(record, null, 2) + "\n",
);
console.log("OK", results.length, "public pages evaluated");
