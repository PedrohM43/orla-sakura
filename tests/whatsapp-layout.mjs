// One public visit in a clean profile. Compare the same document with and
// without a split. Do not interact with site content or collect credentials.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { engine, flags, origin } from "./browser.mjs";
import { socialApps } from "../core/apps.ts";
import { digest, websiteInventory } from "./inventory.mjs";
import { until } from "./until.mjs";

const live = process.argv.includes("--online");
const out = path.join(live ? "artifacts" : ".cache", "whatsapp-layout.json");
const target = "https://web.whatsapp.com/";
assert.equal(socialApps.find((a) => a.id === "whatsapp").url, target);
const installed = websiteInventory();
if (live) {
  assert(!fs.existsSync(out));
  const prior = JSON.parse(fs.readFileSync("artifacts/social-rail.json"));
  assert.equal(prior.receiptSHA256, installed.receiptSHA256);
  const visit = prior.observations.find((t) => t.id === "whatsapp");
  assert(
    visit.http === 200 &&
      visit.reused &&
      !visit.unsupported &&
      !visit.challenge,
  );
}
const result = {
  ...installed,
  platform: process.platform,
  online: live,
  sourceSHA256: digest("tests/whatsapp-layout.mjs"),
  appsSHA256: digest("core/apps.ts"),
  started: new Date().toISOString(),
  sameTab: false,
  sameDocument: false,
  crashes: 0,
  ok: false,
};
const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-layout-"));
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
    ignoreDefaultArgs: true,
    headless: true,
    viewport: null,
    acceptDownloads: false,
    timeout: 90000,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "--window-size=1536,960",
      ...(live ? [] : ["--host-resolver-rules=MAP * ~NOTFOUND"]),
      "about:blank",
    ],
  });
  ctx.on("page", (p) => p.on("crash", () => result.crashes++));
  if (!live)
    await ctx.route(/^https?:\/\//, (route) =>
      route.request().url() === target
        ? route.fulfill({
            contentType: "text/html",
            body: "<!doctype html><style>@media(max-width:900px){button{display:none}}</style><main>Test view <button>Log in with phone number</button></main>",
          })
        : route.abort(),
    );
  const home = ctx.pages()[0];
  await home.goto("chrome://newtab/");
  await home.waitForURL(origin + "index.html", { timeout: 60000 });
  await until(home, async () => {
    const { prefs, policyError } = await chrome.storage.local.get([
      "prefs",
      "policyError",
    ]);
    const enabled = await chrome.declarativeNetRequest.getEnabledRulesets();
    return (
      policyError === "" &&
      (prefs?.mode ?? "standard") === "standard" &&
      ["ads", "base", "privacy", "threat"].every((s) => enabled.includes(s))
    );
  });
  const [app] = await Promise.all([
    ctx.waitForEvent("page", { timeout: 60000 }),
    home.locator('[data-app="whatsapp"]').click(),
  ]);
  await app.waitForURL((u) => u.origin === new URL(target).origin, {
    timeout: 60000,
    waitUntil: "domcontentloaded",
  });
  const id = await until(
    home,
    async (url) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      if (
        tabs.length === 2 &&
        tabs[0].splitViewId >= 0 &&
        tabs[1].splitViewId === tabs[0].splitViewId &&
        tabs[0].url?.startsWith(url)
      )
        return tabs[0].id;
      return false;
    },
    target,
  );
  const documentStart = await app.evaluate(() => performance.timeOrigin);
  const read = async () => {
    await app.bringToFront();
    await until(
      app,
      () => document.hasFocus() && document.visibilityState === "visible",
    );
    await delay(live ? 20000 : 700);
    return app.evaluate(() => {
      if (location.origin !== "https://web.whatsapp.com")
        throw Error("Unexpected destination");
      // Read only visible text locally. Never return text, images, attributes or page addresses.
      const text = (document.body?.innerText ?? "").replace(/\s+/g, " ");
      const visibleActions = [
        ...document.querySelectorAll("button,a,[role='button']"),
      ]
        .filter((el) => el.getClientRects().length)
        .some((el) =>
          /log in|sign in|phone number|n[uú]mero de telefone|entrar|iniciar sess[aã]o|iniciar sesi[oó]n/i.test(
            el.innerText || "",
          ),
        );
      return {
        width: innerWidth,
        status:
          performance.getEntriesByType("navigation")[0]?.responseStatus ?? null,
        painted:
          performance.getEntriesByName("first-contentful-paint").length > 0,
        loginText:
          /link a device|link your account|log in|sign in|entrar|conectar aparelho|conectar sua conta|qr code|c[oó]digo qr|iniciar sess[aã]o/i.test(
            text,
          ),
        visibleActions,
        instructions:
          /linked devices|dispositivos (?:vinculados|conectados)|aparelhos conectados|vincular (?:um )?(?:aparelho|dispositivo)|scan (?:this |the )?(?:code|qr)|escaneie (?:o |este )?c[oó]digo/i.test(
            text,
          ),
        small:
          /make (?:this|the) window (?:larger|wider)|window is too small|aumente o tamanho da janela|janela (?:muito )?pequena/i.test(
            text,
          ),
        connectionError:
          /network error|connection failed|can[’']t connect|n[aã]o foi poss[ií]vel (?:se )?conectar|sem conex[aã]o/i.test(
            text,
          ),
        unsupported:
          /unsupported browser|update your browser|browser (?:is )?not supported|atualize (?:o |seu )?navegador|navegador incompat[ií]vel/i.test(
            text,
          ),
        challenge:
          /access denied|checking your browser|verify (?:that )?you are human|acesso negado/i.test(
            text,
          ),
      };
    });
  };
  result.split = await read();
  console.log("Split", result.split);
  assert(!result.split.challenge && result.split.status === 200);
  await home
    .getByRole("button", { name: "Encerrar divisão do app", exact: true })
    .first()
    .click();
  result.sameTab = await until(
    home,
    async ({ id, target }) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      return (
        tabs.length === 2 &&
        !tabs.some((t) => t.splitViewId >= 0) &&
        tabs.some((t) => t.id === id && t.url?.startsWith(target))
      );
    },
    { id, target },
  );
  result.full = await read();
  console.log("Full", result.full);
  result.sameDocument =
    documentStart === (await app.evaluate(() => performance.timeOrigin));
  await ctx.close();
  ctx = undefined;
  assert.deepEqual(websiteInventory(), installed);
  result.ok =
    result.sameDocument &&
    result.sameTab &&
    result.crashes === 0 &&
    [result.split, result.full].every(
      (v) => v.status === 200 && !v.challenge && !v.unsupported && v.painted,
    );
  assert(result.ok, "Incomplete comparison");
} finally {
  await ctx?.close().catch(() => {});
  fs.rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 8,
    retryDelay: 400,
  });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  result.finished = new Date().toISOString();
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n", {
    flag: live ? "wx" : "w",
  });
}
