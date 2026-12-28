/**
 * Regression check for the compiled fork (0004 and 0006). The control run on
 * the portable engine must reject all aliases. Never record hardware values.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import fs from "node:fs";
import { createServer } from "node:http";
import { browser, engine, origin, id } from "./browser.mjs";

const control = process.argv.includes("--control");
const report = {
  platform: process.platform,
  date: new Date().toISOString(),
  control,
  checks: [],
};
const check = (label) => {
  console.log("OK", label);
  report.checks.push(label);
};
const server = createServer((request, response) => {
  if (request.url === "/worker.js") {
    response.writeHead(200, { "Content-Type": "text/javascript" });
    response.end(
      "postMessage(navigator.hardwareConcurrency === 4 && navigator.deviceMemory === 4)",
    );
  } else {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end("<!doctype html><title>Teste local</title>");
  }
});
const aliases = [
  ["", "", ""],
  ["privacy", "#privacy", "Privacidade"],
  ["settings", "#options", "Personalizar"],
];
const blocked = [
  "unknown",
  "privacy?origin=local",
  "settings#private",
  "?q=ignored",
  "settings/",
];
const failClosed = async (ctx, suffix) => {
  const page = await ctx.newPage();
  try {
    // Start in an inert document so a rejected navigation cannot be confused
    // with the extension override in an already open tab.
    await page.goto("about:blank");
    try {
      await page.goto("chrome://orla/" + suffix, {
        waitUntil: "domcontentloaded",
      });
    } catch (error) {
      assert.match(error.message, /net::ERR_|Navigation to invalid URL/);
    }
    // Chromium commits its local error document after rejecting page.goto().
    await page.waitForFunction(
      () => location.protocol !== "about:" && document.readyState !== "loading",
      undefined,
      { polling: 100 },
    );
    assert(!page.url().startsWith(origin));
    const extension = await page.evaluate(
      () => globalThis.chrome?.runtime?.id || "",
    );
    assert.notEqual(extension, id);
    assert.equal(await page.locator(".app-rail, .home-canvas").count(), 0);
  } finally {
    await page.close();
  }
};

let bare, ctx;
try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  fs.mkdirSync("artifacts", { recursive: true });
  bare = await chromium.launch({
    executablePath: engine,
    chromiumSandbox: true,
    args: [
      "--disable-extensions",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ],
  });
  const session = await bare.newContext();
  const sample = await session.newPage();
  await sample.goto("http://127.0.0.1:" + server.address().port + "/");
  report.normalized = await sample.evaluate(async () => {
    const worker = new Worker("/worker.js");
    try {
      const background = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("worker timeout")), 30000);
        worker.onmessage = (e) => {
          clearTimeout(timer);
          resolve(e.data);
        };
        worker.onerror = () => {
          clearTimeout(timer);
          reject(Error("worker error"));
        };
      });
      return {
        page:
          navigator.hardwareConcurrency === 4 && navigator.deviceMemory === 4,
        worker: background,
      };
    } finally {
      worker.terminate();
    }
  });
  if (!control)
    assert.deepEqual(report.normalized, { page: true, worker: true });
  check(
    control
      ? "Controle de página e worker sem a extensão"
      : "Valores de hardware normalizados na página e no worker sem a extensão",
  );
  await failClosed(session, "");
  check("Sem extensão, o nome interno não dá acesso à interface");
  await bare.close();
  bare = undefined;
  ({ ctx } = await browser({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  }));
  report.version = ctx.browser().version();
  for (const [suffix, hash, title] of aliases) {
    if (control) {
      await failClosed(ctx, suffix);
      continue;
    }
    const page = await ctx.newPage();
    await page.goto("chrome://orla/" + suffix);
    await page.locator(".app-rail").waitFor();
    const result = await page.evaluate(() => ({
      href: location.href,
      id: chrome.runtime.id,
      webUI: typeof chrome.send,
    }));
    assert.deepEqual(result, {
      href: origin + "index.html" + hash,
      id,
      webUI: "undefined",
    });
    if (title) {
      await page
        .locator("dialog[open]")
        .getByText(title, { exact: true })
        .first()
        .waitFor();
    } else {
      await page.locator(".home-canvas").waitFor();
      assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    await page.close();
  }
  check(
    control
      ? "Motor de controle sem os três atalhos do fork"
      : "Início, privacidade e ajustes abrem com a origem da extensão",
  );
  for (const suffix of blocked) await failClosed(ctx, suffix);
  check("Caminhos extras, parâmetros e fragmentos recusados");
  report.ok = true;
} finally {
  await ctx?.close();
  await bare?.close();
  server.close();
  fs.writeFileSync(
    "artifacts/native-pages" + (control ? "-control" : "") + ".json",
    JSON.stringify(report, null, 2),
  );
}
