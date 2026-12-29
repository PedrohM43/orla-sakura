// Compare the same Chromium binary, local workloads and test controls.
// Measure only browser-reported processes in temporary, isolated profiles.
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { browser, ext, origin } from "./browser.mjs";
import { railButton, clickInPanel } from "./pane-controls.mjs";

const previous = process.env.ORLA_PREVIOUS_EXTENSION;
assert(previous, "Indique a versão anterior em ORLA_PREVIOUS_EXTENSION.");
const smoke = process.argv.includes("--smoke");
const rounds = smoke ? 1 : 3;
const interval = smoke ? 700 : 4000;
const readings = [];
const sources = [previous, ext];
const manifests = sources.map((dir) =>
  JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"))),
);
assert.equal(manifests[0].key, manifests[1].key);
assert.notEqual(manifests[0].version, manifests[1].version);
let engine;
const read = async (api) =>
  (await api.send("SystemInfo.getProcessInfo")).processInfo.filter(
    (item) => item.id > 0,
  );
const ids = (processes) => processes.map((x) => x.id).sort((a, b) => a - b);
const total = (processes) => processes.reduce((sum, p) => sum + p.cpuTime, 0);
async function measure(api, version, round, scenario) {
  await wait(smoke ? 400 : 1600);
  for (let attempt = 0; attempt < 6; attempt++) {
    const initial = await read(api);
    const start = performance.now();
    await wait(interval);
    const end = await read(api);
    const seconds = (performance.now() - start) / 1000;
    const pids = ids(end);
    if (ids(initial).join() !== pids.join()) continue;
    const mem = JSON.parse(
      execFileSync(
        process.platform === "win32" ? "python" : "python3",
        ["tests/memory.py", ...pids.map(String)],
        { encoding: "utf8", windowsHide: true },
      ),
    );
    if (
      mem.missing ||
      !mem.uss ||
      mem.processes !== pids.length ||
      ids(await read(api)).join() !== pids.join()
    )
      continue;
    const cpu = (100 * (total(end) - total(initial))) / seconds;
    assert(cpu >= 0);
    const reading = {
      version,
      round,
      scenario,
      processes: mem.processes,
      ussMiB: mem.uss / 1048576,
      cpuOneCorePct: cpu,
      seconds,
    };
    readings.push(reading);
    console.log(
      version,
      round,
      scenario,
      reading.ussMiB.toFixed(1) + " MiB",
      cpu.toFixed(2) + "%",
    );
    return;
  }
  throw Error("O conjunto de processos mudou durante a coleta.");
}
async function sample(index, round) {
  const version = manifests[index].version;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-usage-"));
  const extension = path.join(root, "extension");
  fs.cpSync(sources[index], extension, {
    recursive: true,
    filter: (f) => path.basename(f) !== "_metadata",
  });
  let ctx;
  try {
    const session = await browser({
      extension,
      args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
    });
    ctx = session.ctx;
    const page = session.page;
    const api = await ctx.browser().newBrowserCDPSession();
    engine ??= ctx.browser().version();
    assert.equal(ctx.browser().version(), engine);
    await page.waitForURL(origin + "index.html");
    assert.equal(
      await page.evaluate(() => chrome.runtime.getManifest().version),
      version,
    );
    await ctx.route(/^https?:\/\//, (route) => {
      const number = route
        .request()
        .url()
        .match(/^https:\/\/demo(\d+)\.test\/$/)?.[1];
      return number
        ? route.fulfill({
            contentType: "text/html; charset=utf-8",
            body:
              "<!doctype html><meta charset=utf-8><link rel=icon href=data:,><title>Página " +
              number +
              "</title><main><h1>Página " +
              number +
              "</h1>" +
              "<p>Texto de leitura para medir o uso do navegador.</p>".repeat(
                28,
              ) +
              "</main>",
          })
        : route.abort();
    });
    let current;
    for (let n = 1; n <= 10; n++) {
      current = n === 1 ? page : await ctx.newPage();
      await current.goto("https://demo" + n + ".test/");
      await railButton(current, "Dividir páginas", false);
      if (n === 1) await measure(api, version, round, "one");
    }
    assert.equal(ctx.pages().length, 10);
    await measure(api, version, round, "ten");
    await railButton(current, "Dividir páginas");
    // The rail uses a closed shadow. Use the browser's child frame list.
    let surface;
    for (let n = 0; n < 100 && !surface; n++) {
      surface = current
        .frames()
        .find((f) => f.url().split("#")[0] === origin + "surface.html");
      if (!surface) await wait(80);
    }
    assert(surface);
    const target = surface.getByTitle("Dividir com a aba ativa · Página 9", {
      exact: true,
    });
    await target.waitFor({ state: "visible" });
    await clickInPanel(target);
    await surface
      .getByRole("button", { name: "Desfazer divisão", exact: true })
      .waitFor();
    assert.equal(ctx.pages().length, 10);
    await measure(api, version, round, "split");
  } finally {
    await ctx?.close();
    fs.rmSync(root, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 250,
    });
  }
}
for (let round = 1; round <= rounds; round++) {
  for (const index of round % 2 ? [0, 1] : [1, 0]) await sample(index, round);
}
const summary = [];
for (const { version } of manifests)
  for (const scenario of ["one", "ten", "split"]) {
    const group = readings.filter(
      (r) => r.version === version && r.scenario === scenario,
    );
    assert.equal(group.length, rounds);
    const median = (key) =>
      group.map((r) => r[key]).sort((a, b) => a - b)[Math.floor(rounds / 2)];
    summary.push({
      version,
      scenario,
      ussMiB: median("ussMiB"),
      cpuOneCorePct: median("cpuOneCorePct"),
    });
  }
console.table(summary);
if (!smoke)
  fs.writeFileSync(
    "artifacts/usage.json",
    JSON.stringify(
      {
        platform: process.platform,
        engine,
        headless: true,
        rounds,
        interval,
        summary,
        readings,
      },
      null,
      2,
    ),
  );
