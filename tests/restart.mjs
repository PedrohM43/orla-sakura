import { until } from "./until.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { browser, origin } from "./browser.mjs";
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-restart-"));
const server = createServer((_, res) => {
  res.setHeader("Content-Type", "text/html");
  res.end(
    "<!doctype html><title>Orla / temporário</title><p>Estado do perfil local</p>",
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port + "/";
const report = { rounds: [] };
try {
  for (const clean of [false, true, null]) {
    const { ctx, page } = await browser({ root });
    try {
      await page.waitForURL(origin + "index.html");
      await until(
        page,
        async () =>
          (await chrome.storage.session.get("started")).started &&
          (await chrome.storage.local.get("policyError")).policyError === "",
      );
      assert.equal(
        await page.evaluate(
          async () =>
            (await chrome.storage.local.get("cleanupError")).cleanupError,
        ),
        undefined,
      );
      const web = await ctx.newPage();
      await web.goto(url);
      if (clean === false) {
        await web.evaluate(() => {
          document.cookie = "restart=ok;max-age=86400";
          localStorage.setItem("demo", "ok");
        });
        await page.evaluate(async (url) => {
          await chrome.bookmarks.create({ title: "Orla restart", url });
          await chrome.storage.local.set({ testPreserve: true });
        }, url);
      }
      const check = await web.evaluate(() => ({
        cookie: document.cookie.includes("restart=ok"),
        storage: localStorage.getItem("demo") === "ok",
      }));
      assert.equal(check.cookie, clean !== null);
      assert.equal(check.storage, clean !== null);
      const kept = await page.evaluate(
        async (url) =>
          !!(await chrome.storage.local.get("testPreserve")).testPreserve &&
          (await chrome.bookmarks.search({ url })).length === 1,
        url,
      );
      assert(kept);
      report.rounds.push({
        step: clean === false ? "seed" : clean ? "kept" : "removed",
        ...check,
        kept,
      });
      if (clean) {
        await page.bringToFront();
        const btn = (name) =>
          page.getByRole("button", { name, exact: true }).first();
        await btn("Proteção ativa").click();
        await btn("Limpar dados").click();
        // Hold storage writes until both toggles have been clicked. Each
        // update must merge with the live settings, not the rendered copy.
        await page.evaluate(() => {
          void navigator.locks.request(
            "orla-prefs",
            () =>
              new Promise((resolve) => {
                window.releasePrefs = resolve;
              }),
          );
        });
        await until(page, () => !!window.releasePrefs);
        try {
          await page.getByRole("switch", { name: "Cookies" }).click();
          await page
            .getByRole("switch", { name: "Armazenamento de sites" })
            .click();
        } finally {
          await page.evaluate(() => window.releasePrefs());
        }
        await until(page, async () => {
          const c = (await chrome.storage.local.get("clearPending"))
            .clearPending;
          return c?.cookies && c.site && !c.history && !c.cache;
        });
        report.queuedChanges = true;
      }
    } finally {
      await ctx.close();
    }
  }
  report.ok = true;
} finally {
  console.log(report);
  fs.writeFileSync("artifacts/restart.json", JSON.stringify(report, null, 2));
  server.close();
  fs.rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 7,
    retryDelay: 400,
  });
}
