// Secondary Windows measurement. Only the packaged Orla and a local Brave
// installation take part. No shared profiles, remote documents or credentials.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";
import { engine, flags, origin } from "./browser.mjs";
import { websiteInventory, digest } from "./inventory.mjs";
import { until } from "./until.mjs";

const pilot = process.argv.includes("--pilot");
const initial = websiteInventory();
const brave = process.env.BRAVE_ENGINE;
assert(brave && fs.statSync(brave).isFile());
const braveHash = digest(brave);
const output = process.env.ORLA_BENCH_FILE;
assert(output && fs.statSync(path.dirname(output)).isDirectory());
const report = {
  ...initial,
  braveHash,
  pilot,
  started: new Date().toISOString(),
  platform: process.platform,
  sources: Object.fromEntries(
    [
      "tests/bench-idle.mjs",
      "tests/bench-idle.py",
      "tests/bench-session.py",
      "tests/memory.py",
    ].map((n) => [n, digest(n)]),
  ),
  times: pilot ? [5, 20, 140] : [60, 1740, 1920],
  runs: [],
};
const html =
  "<!doctype html><meta charset=utf-8><title>Enseada Local</title><link rel=icon href=data:,><style>body{font:16px system-ui;max-width:900px;margin:auto}p{padding:12px}b{color:teal}</style><h1>Viagem pelo litoral</h1>" +
  "<p><b>Barcos e rios.</b> Uma página local sem recursos externos, com texto e elementos para layout e pintura.</p>".repeat(
    180,
  );
let hits;
const server = createServer((req, res) => {
  if (req.method === "GET" && /^\/[0-9]$/.test(req.url)) {
    hits[Number(req.url[1])]++;
    res.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": "text/html; charset=utf-8",
    });
    return res.end(html);
  }
  res.writeHead(404);
  res.end();
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port + "/";
const urls = Array.from({ length: 10 }, (_, i) => base + i);
const median = (a) => [...a].sort((x, y) => x - y)[1];
async function sample(api, started, target) {
  await delay(Math.max(0, started + target * 1000 - performance.now()));
  const seconds = Math.floor((performance.now() - started) / 1000);
  const samples = [];
  let retries = 0;
  async function ids() {
    const { processInfo } = await api.send("SystemInfo.getProcessInfo");
    return processInfo
      .map((p) => p.id)
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
  }
  while (samples.length < 3) {
    const pids = await ids();
    const snapshot = JSON.parse(
      execFileSync("python", ["tests/memory.py", ...pids.map(String)], {
        encoding: "utf8",
        windowsHide: true,
      }),
    );
    if (
      !snapshot.processes ||
      snapshot.missing ||
      JSON.stringify(pids) !== JSON.stringify(await ids())
    ) {
      assert(++retries <= 8, "Unstable process inventory");
      await delay(320);
      continue;
    }
    samples.push(snapshot);
    await delay(900);
  }
  const uss = median(samples.map((s) => s.uss)),
    rss = median(samples.map((s) => s.rss));
  const ended = Math.floor((performance.now() - started) / 1000);
  assert(
    seconds + 1 >= target && ended < target + 45,
    "Sampling interval exceeded",
  );
  console.log(target, "s", Math.round(uss / 1048576), "MiB USS");
  return { target, seconds, ended, retries, samples, uss, rss };
}

async function trial(name) {
  const orla = name === "Orla";
  const profile = fs.mkdtempSync(path.join(tmpdir(), "orla-10-idle-"));
  const item = {
    name,
    started: new Date().toISOString(),
    readings: [],
    crashes: 0,
  };
  let ctx;
  hits = Array(10).fill(0);
  console.log(item.started, name);
  try {
    if (orla) {
      fs.mkdirSync(path.join(profile, "Default"));
      fs.copyFileSync(
        "core/preferences.json",
        path.join(profile, "Default/Preferences"),
      );
      fs.copyFileSync(
        "core/local-state.json",
        path.join(profile, "Local State"),
      );
    }
    ctx = await chromium.launchPersistentContext(profile, {
      executablePath: orla ? engine : brave,
      chromiumSandbox: true,
      headless: true,
      viewport: null,
      acceptDownloads: false,
      timeout: 90000,
      ignoreDefaultArgs: true,
      args: [
        ...(orla
          ? flags
          : [
              "--no-first-run",
              "--no-default-browser-check",
              "--disable-background-networking",
            ]),
        "--user-data-dir=" + profile,
        "--headless",
        "--remote-debugging-pipe",
        "--window-size=1200,800",
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
        "about:blank",
      ],
    });
    item.version = ctx.browser().version();
    const api = await ctx.browser().newBrowserCDPSession();
    // Some headless builds expose a context before the initial target exists.
    const first =
      ctx.pages()[0] ??
      (await ctx
        .waitForEvent("page", { timeout: 8000 })
        .catch(() => ctx.pages()[0] ?? ctx.newPage()));
    for (const page of ctx.pages()) if (page !== first) await page.close();
    const watch = (page) => page.on("crash", () => item.crashes++);
    ctx.on("page", watch);
    watch(first);
    if (orla) {
      await first.goto("chrome://newtab/");
      await first.waitForURL(origin + "index.html", { timeout: 60000 });
      await until(first, async () => {
        const { policyError, prefs } = await chrome.storage.local.get([
          "policyError",
          "prefs",
        ]);
        const ids = await chrome.declarativeNetRequest.getEnabledRulesets();
        return (
          policyError === "" &&
          (prefs?.mode ?? "standard") === "standard" &&
          (prefs?.sleep ?? 30) === 30 &&
          (await chrome.alarms.get("orla-sleep"))?.periodInMinutes === 1 &&
          ["base", "ads", "privacy", "threat"].every((n) => ids.includes(n))
        );
      });
      if (pilot)
        await first.evaluate(async () => {
          const { prefs } = await chrome.storage.local.get("prefs");
          await chrome.storage.local.set({ prefs: { ...prefs, sleep: 1 } });
        });
    }
    for (const [i, url] of urls.entries()) {
      const p = i === 0 ? first : await ctx.newPage();
      await p.goto(url);
      assert.equal(await p.title(), "Enseada Local");
      assert.equal(await p.locator("p").count(), 180);
    }
    assert.equal(ctx.pages().length, 10);
    assert.deepEqual(hits, Array(10).fill(1));
    const zero = performance.now();
    for (const t of report.times)
      item.readings.push(await sample(api, zero, t));
    assert.deepEqual(hits, Array(10).fill(1), "A tab reloaded while idle");
    item.initialLoads = hits.reduce((a, b) => a + b, 0);
    // Open the status view only after the last sample. No page or worker
    // evaluations take place while the ten local documents are waiting.
    const inspect = await ctx.newPage();
    if (orla) {
      await inspect.goto(origin + "index.html");
      const tabs = await inspect.evaluate(
        async (urls) =>
          (await chrome.tabs.query({ currentWindow: true }))
            .filter((t) => urls.includes(t.url))
            .map((t) => ({ id: t.id, url: t.url, discarded: t.discarded })),
        urls,
      );
      assert.equal(new Set(tabs.map((t) => t.url)).size, 10);
      item.suspended = tabs.filter((t) => t.discarded).length;
      item.probe = "tabs";
      const target = tabs.find((t) => t.discarded);
      if (target) {
        await inspect.evaluate(
          (id) => chrome.tabs.update(id, { active: true }),
          target.id,
        );
        await until(
          inspect,
          async (id) => {
            const t = await chrome.tabs.get(id);
            return (
              !t.discarded &&
              t.status === "complete" &&
              t.title === "Enseada Local"
            );
          },
          target.id,
        );
        assert.equal(hits[urls.indexOf(target.url)], 2);
        item.reload = true;
      }
    } else {
      await inspect.goto("chrome://discards/");
      const cells = inspect
        .locator("discards-tab tbody tr")
        .filter({ hasText: "Enseada Local" });
      await cells.nth(9).waitFor({ state: "attached" });
      const states = await cells.evaluateAll(
        (rows, urls) =>
          rows
            .filter((r) =>
              urls.includes(r.querySelector(".tab-url-cell")?.innerText.trim()),
            )
            .map((r) =>
              Array.from(r.cells, (c) => c.innerText.trim().toLowerCase()),
            ),
        urls,
      );
      assert.equal(states.length, 10);
      const found = states.map((s) =>
        s.includes("loaded")
          ? false
          : s.includes("discarded") || s.includes("unloaded")
            ? true
            : null,
      );
      assert(!found.includes(null), "Unexpected tab state in Brave");
      item.suspended = found.filter(Boolean).length;
      item.probe = "discards";
    }
    assert.equal(item.crashes, 0);
    console.log(name, "suspended", item.suspended, "of 10");
  } finally {
    await ctx?.close();
    await delay(900);
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 6,
      retryDelay: 300,
    });
  }
  item.finished = new Date().toISOString();
  report.runs.push(item);
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
}
try {
  for (const name of pilot
    ? ["Brave", "Orla"]
    : ["Orla", "Brave", "Brave", "Orla"])
    await trial(name);
  assert.deepEqual(websiteInventory(), initial);
  assert.equal(digest(brave), braveHash);
  report.finished = new Date().toISOString();
  report.ok = true;
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
} finally {
  server.close();
}
