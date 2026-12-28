import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import { engine, flags, ext, origin } from "./browser.mjs";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const brave =
  process.env.BRAVE_ENGINE ||
  "C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe";
const rounds = Number(process.env.ROUNDS || 4);
const reopen = process.env.ORLA_BENCH_REOPEN === "1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return (s[Math.floor(s.length / 2)] + s[Math.ceil(s.length / 2) - 1]) / 2;
};
const fixture =
  "<!doctype html><meta charset=utf-8><title>Enseada</title><style>body{font:16px system-ui;max-width:900px;margin:auto}p{padding:12px}b{color:teal}</style><h1>Viagem pelo litoral</h1>" +
  "<p><b>Barcos e rios.</b> Uma página local sem recursos externos, com texto e elementos para layout e pintura.</p>".repeat(
    180,
  );
const server = createServer((_, r) => {
  r.setHeader("Cache-Control", "no-store");
  r.setHeader("Content-Type", "text/html");
  r.end(fixture);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const mixed = process.env.ORLA_MIXED === "1";
const site = (n) =>
  "http://" +
  (mixed ? "site" + n + ".test" : "127.0.0.1") +
  ":" +
  server.address().port +
  "/";
const edition = process.env.ORLA_BENCH_EDITION === "sakura" ? "-sakura" : "";
const digest = (name) =>
  createHash("sha256")
    .update(fs.readFileSync(path.join(ext, name)))
    .digest("hex");
const report = {
  appSHA256: digest("app.js"),
  workerSHA256: digest("worker.js"),
  mixedSites: mixed,
  platform: process.platform,
  date: new Date().toISOString(),
  rounds,
  reopen,
  mode: "headless; 10 identical loopback pages; new profiles; 3 samples per round; bytes",
  runs: [],
  summary: {},
};
fs.mkdirSync("artifacts", { recursive: true });
const save = () =>
  fs.writeFileSync(
    "artifacts/bench" + edition + (mixed ? "-mixed" : "") + ".json",
    JSON.stringify(report, null, 2),
  );
async function run(name, i) {
  const isOrla = name === "Orla",
    root = fs.mkdtempSync(path.join(tmpdir(), "orla-bench-"));
  let ctx;
  try {
    const launch = () =>
      chromium.launchPersistentContext(root, {
        executablePath: isOrla ? engine : brave,
        chromiumSandbox: true,
        headless: true,
        viewport: { width: 1200, height: 800 },
        ignoreDefaultArgs: [
          "--disable-extensions",
          "--disable-component-extensions-with-background-pages",
        ],
        args: [
          ...(isOrla ? flags : []),
          ...(mixed ? ["--host-resolver-rules=MAP *.test 127.0.0.1"] : []),
        ],
      });
    const start = performance.now();
    ctx = await launch();
    const launchMs = Math.round(performance.now() - start);
    const api = await ctx.browser().newBrowserCDPSession();
    const pages = ctx.pages();
    for (const p of pages.slice(1)) await p.close();
    const t = performance.now();
    await pages[0].goto(site(0));
    const firstMs = Math.round(performance.now() - start);
    for (let n = 1; n < 10; n++) {
      const p = await ctx.newPage();
      await p.goto(site(n));
    }
    const loadMs = Math.round(performance.now() - t);
    await sleep(4000);
    const active = ctx.pages();
    assert.equal(active.length, 10);
    assert(
      (await Promise.all(active.map((p) => p.title()))).every(
        (title) => title === "Enseada",
      ),
    );
    if (isOrla)
      assert(
        ctx.serviceWorkers().some((w) => w.url() === origin + "worker.js"),
        "O módulo do Orla está ausente",
      );
    const samples = [];
    let retries = 0;
    for (let n = 0; n < 3; n++) {
      const { processInfo } = await api.send("SystemInfo.getProcessInfo");
      const ids = processInfo.map((x) => x.id).filter((x) => x > 0);
      const mem = JSON.parse(
        execFileSync(
          process.platform === "win32" ? "python" : "python3",
          ["tests/memory.py", ...ids.map(String)],
          { encoding: "utf-8" },
        ),
      );
      const current = await api.send("SystemInfo.getProcessInfo");
      const afterwards = current.processInfo
        .map((x) => x.id)
        .filter((x) => x > 0);
      if (
        !mem.processes ||
        mem.missing ||
        ids.length !== afterwards.length ||
        ids.some((pid) => !afterwards.includes(pid))
      ) {
        if (++retries > 8)
          throw Error("Incomplete process snapshot " + JSON.stringify(mem));
        await sleep(320);
        n--;
        continue;
      }
      samples.push(mem);
      await sleep(900);
    }
    const row = {
      name,
      i,
      version: ctx.browser().version(),
      launchMs,
      firstMs,
      loadMs,
      samples,
      retries,
      rss: median(samples.map((x) => x.rss)),
      uss: median(samples.map((x) => x.uss)),
    };
    // The reopen uses the same throwaway profile, executable and switches.
    // It follows the memory snapshots so it cannot affect their process list.
    if (reopen) {
      await ctx.close();
      ctx = null;
      await sleep(800);
      const again = performance.now();
      ctx = await launch();
      row.reopenMs = Math.round(performance.now() - again);
      const pages = ctx.pages();
      for (const page of pages.slice(1)) await page.close();
      await pages[0].goto(site(0));
      row.reopenFirstMs = Math.round(performance.now() - again);
      assert.equal(await pages[0].title(), "Enseada");
      assert.equal(ctx.browser().version(), row.version);
      if (isOrla) {
        const worker = (w) => w.url() === origin + "worker.js";
        const live =
          ctx.serviceWorkers().find(worker) ??
          (await ctx.waitForEvent("serviceworker", {
            predicate: worker,
            timeout: 15000,
          }));
        const enabled = await live.evaluate(() =>
          chrome.declarativeNetRequest.getEnabledRulesets(),
        );
        assert(
          ["base", "ads", "privacy", "threat"].every((id) =>
            enabled.includes(id),
          ),
        );
      }
    }
    report.runs.push(row);
    save();
    console.log(
      name,
      i,
      Math.round(row.uss / 1048576),
      "MiB USS",
      Math.round(row.rss / 1048576),
      "MiB RSS",
      firstMs,
      "ms",
    );
  } finally {
    await ctx?.close();
    await sleep(800);
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 6,
      retryDelay: 300,
    });
  }
}
try {
  for (let i = 1; i <= rounds; i++)
    for (const n of i % 2 ? ["Orla", "Brave"] : ["Brave", "Orla"])
      await run(n, i);
  for (const name of ["Orla", "Brave"]) {
    const subset = report.runs.filter((x) => x.name === name);
    report.summary[name] = Object.fromEntries(
      [
        "launchMs",
        "firstMs",
        "loadMs",
        "uss",
        "rss",
        ...(reopen ? ["reopenMs", "reopenFirstMs"] : []),
      ].map((k) => [k, median(subset.map((x) => x[k]))]),
    );
  }
  console.log(report.summary);
  save();
} finally {
  server.close();
}
