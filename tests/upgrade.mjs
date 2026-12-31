// A real profile is never used. Set ORLA_PREVIOUS_EXTENSION to the extension
// directory of a released ZIP, extracted into a separate test directory.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { ext, engine, origin, workerURL } from "./browser.mjs";
import { until } from "./until.mjs";

const previous = process.env.ORLA_PREVIOUS_EXTENSION;
assert(
  previous,
  "Indique a extensão de teste anterior em ORLA_PREVIOUS_EXTENSION.",
);
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "orla-upgrade-"));
const settings = JSON.parse(fs.readFileSync("core/flags.json"));
const prior = JSON.parse(fs.readFileSync(path.join(previous, "manifest.json")));
const next = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json")));
assert.notEqual(prior.version, next.version);
assert.equal(prior.key, next.key);
const sample = "https://amostra.orla.test/";
const results = [];
const copy = (from, to) =>
  fs.cpSync(from, to, {
    recursive: true,
    filter: (f) => path.basename(f) !== "_metadata",
  });
async function phase(root, addon, step, pending) {
  const args = [
    ...settings,
    "--load-extension=" + addon,
    "--host-resolver-rules=MAP * ~NOTFOUND",
  ];
  const browser = await chromium.launchPersistentContext(root, {
    executablePath: engine,
    headless: true,
    chromiumSandbox: true,
    locale: "pt-BR",
    ignoreDefaultArgs: [
      "--disable-extensions",
      "--disable-component-extensions-with-background-pages",
    ],
    args,
  });
  try {
    const page = browser.pages()[0];
    const testLaunch = step === 1 && pending;
    if (testLaunch) {
      await page
        .goto(pathToFileURL(path.join(addon, "inicio-orla.html")).href)
        .catch((e) => {
          if (!String(e).includes("ERR_ABORTED")) throw e;
        });
    } else await page.goto("chrome://newtab/");
    // Only the preview launcher's startup document opens the Spaces view.
    // A regular new tab in the same build still opens the default page.
    const spaces = testLaunch && process.argv.includes("--spaces-preview");
    await page.waitForURL(
      origin + (spaces ? "index.html#espacos" : "index.html"),
      {
        timeout: 20000,
      },
    );
    if (!pending || step !== 0)
      await until(
        page,
        async () =>
          (await chrome.storage.session.get("started")).started &&
          (await chrome.storage.local.get("policyError")).policyError === "",
        null,
        { timeout: 20000 },
      );
    await browser.route(sample, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>Orla local</title><p>Demonstração</p>",
      }),
    );
    // Seed a real 0.8 profile through its own UI. The pending-cleanup case
    // intentionally has no worker, so it cannot run workspace commands.
    if (
      !pending &&
      prior.version.startsWith("0.8.") &&
      next.version.startsWith("0.9.")
    ) {
      const click = (name) =>
        page.getByRole("button", { name, exact: true }).first().click();
      const choose = (name) =>
        page
          .locator(".os-select")
          .getByRole("button", { name, exact: true })
          .click();
      const marker = "Caderno da versão anterior";
      await page.evaluate(() => {
        location.hash = "espacos";
      });
      await page.waitForSelector(".os-select");
      if (step === 0) {
        await choose("Estudos");
        await page.getByLabel("Minhas notas").fill(marker);
        await until(
          page,
          async (text) =>
            JSON.stringify(await chrome.storage.local.get(null)).includes(text),
          marker,
        );
        await click("Gerenciar espaços");
        await click("Novo espaço");
        await page.getByLabel("Nome do espaço").fill("Cinema");
        await click("Criar espaço");
      } else {
        const bar = page.locator(".os-select");
        await bar
          .getByRole("button", { name: "Cinema · Orla", exact: true })
          .waitFor();
        assert.equal(await bar.getByRole("button").count(), 7);
        assert.equal(
          await bar.locator("[aria-pressed=true]").getAttribute("data-space"),
          "custom",
        );
        await choose("Estudos");
        await page.locator(".os-journal textarea:enabled").waitFor();
        assert.equal(
          await page.getByLabel("Minhas notas").inputValue(),
          marker,
        );
        await choose("Cinema");
      }
      await page.waitForSelector(
        '.os-select [data-space="custom"][aria-pressed="true"]',
      );
      console.log(
        "OK migração de Espaços, etapa",
        step,
        "com nome reservado e caderno local.",
      );
    }
    const tab = await browser.newPage();
    await tab.goto(sample);
    if (step === 0) {
      await tab.evaluate(() => {
        localStorage.setItem("orla-demo", "data");
        document.cookie = "demo=ok;Max-Age=1800;Secure;Path=/";
      });
      await page.evaluate(
        async ({ sample, pending }) => {
          const { prefs = {} } = await chrome.storage.local.get("prefs");
          const clear = {
            history: false,
            cache: false,
            cookies: pending,
            site: pending,
          };
          await chrome.storage.local.set({
            prefs: {
              ...prefs,
              scene: 4,
              railSide: "right",
              openSide: "left",
              trusted: ["m.youtube.com"],
              clear,
            },
            clearPending: clear,
          });
          await chrome.bookmarks.create({ title: "Exemplo", url: sample });
        },
        { sample, pending },
      );
    }
    if (step === 1) {
      // An upgraded profile gets the player filter but keeps site exceptions.
      await until(page, async () => {
        const players = (
          await chrome.scripting.getRegisteredContentScripts()
        ).filter((s) => s.js.includes("youtube-player.js"));
        return (
          players.length === 2 &&
          players.every((s) => !s.matches.includes("https://m.youtube.com/*"))
        );
      });
      await page.evaluate(async (pending) => {
        const { prefs } = await chrome.storage.local.get("prefs");
        await chrome.storage.local.set({
          prefs: {
            ...prefs,
            youtubeAds: !pending,
            communityFilters: false,
            portugueseFilters: false,
            personalFilters: "||patrocinio.orla.test^$script",
          },
        });
      }, pending);
    }
    if (step > 0) {
      await until(
        page,
        async (pending) => {
          const dnr = chrome.declarativeNetRequest;
          const on = await dnr.getEnabledRulesets();
          const personal = await dnr.getDynamicRules();
          const players = (
            await chrome.scripting.getRegisteredContentScripts()
          ).filter((s) => s.js.includes("youtube-player.js"));
          return (
            players.length === (pending ? 0 : 2) &&
            players.every(
              (s) => !s.matches.includes("https://m.youtube.com/*"),
            ) &&
            on.includes("ads") &&
            on.includes("ads_standalone") &&
            on.includes("threat") &&
            !on.includes("community") &&
            !on.includes("portuguese") &&
            !on.includes("portuguese_standalone") &&
            personal.some(
              (r) =>
                r.action.type === "block" &&
                r.condition.requestDomains?.includes("patrocinio.orla.test"),
            )
          );
        },
        pending,
      );
    }
    const status = await page.evaluate(async (sample) => {
      const { prefs, cleanupError } = await chrome.storage.local.get([
        "prefs",
        "cleanupError",
      ]);
      const { profileStarted, started } = await chrome.storage.session.get([
        "profileStarted",
        "started",
      ]);
      return {
        version: chrome.runtime.getManifest().version,
        started: !!started,
        confirmed: !!profileStarted,
        policy:
          (await chrome.privacy.websites.thirdPartyCookiesAllowed.get({}))
            .value === false,
        saved:
          prefs?.railSide === "right" &&
          prefs?.openSide === "left" &&
          prefs?.scene === 4,
        cleanupError: !!cleanupError,
        bookmark: (await chrome.bookmarks.search({ url: sample })).length === 1,
      };
    }, sample);
    const data = await tab.evaluate(() => ({
      site: localStorage.getItem("orla-demo") === "data",
      cookie: document.cookie.includes("demo=ok"),
    }));
    const currentWorker = browser
      .serviceWorkers()
      .some((w) => w.url() === workerURL);
    const row = { pending, step, ...status, ...data, currentWorker };
    console.log(JSON.stringify(row));
    results.push(row);
    assert.equal(status.version, step === 0 ? prior.version : next.version);
    assert(status.saved && status.bookmark && !status.cleanupError);
    if (step > 0) assert(status.started && status.policy && currentWorker);
    assert.equal(data.site, !pending || step === 0);
    assert.equal(data.cookie, !pending || step === 0);
  } finally {
    await browser.close();
  }
}
try {
  for (const pending of [false, true]) {
    const base = path.join(folder, pending ? "pendente" : "normal");
    const root = path.join(base, "profile"),
      addon = path.join(base, "extension");
    copy(previous, addon);
    if (pending) {
      // Emulate an interrupted close without killing any browser process.
      // The seed worker never handles cleanup. The new code runs unmodified.
      fs.writeFileSync(
        path.join(addon, prior.background.service_worker),
        "// Seed with pending cleanup\n",
      );
    }
    await phase(root, addon, 0, pending);
    fs.renameSync(addon, path.join(base, "previous"));
    copy(ext, addon);
    await phase(root, addon, 1, pending);
    await phase(root, addon, 2, pending);
  }
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/upgrade.json",
    JSON.stringify({ ok: true, results }, null, 2),
  );
  console.log(
    "OK: atualização, dados de exemplo, limpeza pendente e segunda abertura",
  );
} finally {
  const here = fs.realpathSync(folder);
  if (
    path.dirname(here) === fs.realpathSync(os.tmpdir()) &&
    /^orla-upgrade-[a-z0-9]{6}$/i.test(path.basename(here))
  )
    fs.rmSync(here, { recursive: true, maxRetries: 7, retryDelay: 400 });
}
