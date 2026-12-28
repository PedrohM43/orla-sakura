import { until } from "./until.mjs";
import { browser, flags, ext, origin } from "./browser.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";

const headed =
  process.platform === "linux" && process.env.ORLA_TEST_XVFB === "1";
let variant;
if (headed) {
  // Only send keys to our own throwaway Xvfb display.
  const display = process.env.DISPLAY?.match(/^:(\d+)$/)?.[1];
  assert(display);
  const pid = fs.readFileSync("/tmp/.X" + display + "-lock", "utf8").trim();
  assert.equal(
    fs.readFileSync("/proc/" + pid + "/comm", "utf8").trim(),
    "Xvfb",
  );
} else {
  // No system permission dialog is available in headless mode. Grant just
  // this capability in a temporary test bundle, never in the shipped file.
  variant = fs.mkdtempSync(path.join(os.tmpdir(), "orla-monitor-"));
  fs.cpSync(ext, variant, { recursive: true });
  const file = path.join(variant, "manifest.json");
  const m = JSON.parse(fs.readFileSync(file));
  // The integrated Windows panel shares nativeMessaging with Muse.
  // The monitor must stay optional with either permission layout.
  const shared = m.permissions.includes("nativeMessaging");
  assert.deepEqual(
    m.optional_permissions,
    shared ? ["processes"] : ["processes", "nativeMessaging"],
  );
  m.permissions.push("processes");
  m.optional_permissions = m.optional_permissions.filter(
    (p) => p !== "processes",
  );
  fs.writeFileSync(file, JSON.stringify(m));
  flags[flags.indexOf("--load-extension=" + ext)] =
    "--load-extension=" + variant;
}
const server = createServer((req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-type", "text/html; charset=UTF-8");
  res.end("<!doctype html><title>Recursos locais</title><p>Uso por aba</p>");
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port;
const report = {
  permission: headed ? "interactive-xvfb" : "test-manifest",
  panelVisibility: "simulated",
};
let ctx;
try {
  const session = await browser({ headed });
  ctx = session.ctx;
  const p = session.page;
  await p.waitForURL(origin + "index.html");
  await until(
    p,
    async () => !!(await chrome.storage.session.get("started")).started,
  );
  const has = () =>
    p.evaluate(async () =>
      chrome.permissions.contains({ permissions: ["processes"] }),
    );
  assert.equal(await has(), !headed);
  const button = (name) => p.getByRole("button", { name, exact: true }).first();
  await button("Personalizar").click();
  await button("Desempenho").click();
  const toggle = p.getByRole("switch", { name: /Medição por processo/ });
  await toggle.click();
  if (headed) {
    await p.waitForTimeout(2200);
    if (!(await has()))
      execFileSync("xdotool", ["key", "--clearmodifiers", "Tab", "Return"]);
  }
  await until(
    p,
    async () => !!(await chrome.storage.local.get("prefs")).prefs?.monitor,
    null,
    { timeout: 12000 },
  );
  assert(await has());
  report.granted = true;
  const select = p.getByLabel("Meta de RAM privada por aba");
  await select.selectOption("128");
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("prefs")).prefs?.ramLimit === 128,
  );
  const side = await ctx.newPage();
  await side.goto(origin + "panel.html");
  // A side panel stays visible alongside the active tab. Emulate that
  // visibility in an ordinary page while keeping the real process API.
  await side.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const web = await ctx.newPage();
  await web.goto(url + "/one");
  await web.bringToFront();
  const block = side.getByRole("group", { name: "Uso dos processos da aba" });
  await block.waitFor({ timeout: 16000 });
  await side.waitForFunction(() =>
    document.querySelector(".process-stats")?.innerText.includes("%"),
  );
  const text = await block.innerText();
  console.log(text);
  assert.match(text, /[\d.]+%/);
  assert.match(text, /[1-9]\d* MiB/);
  assert.match(text, /[\d.]+ KiB\/s/);
  report.metrics = text;
  const second = await ctx.newPage();
  await second.goto(url + "/two");
  await second.bringToFront();
  const shared = await p.evaluate(async (url) => {
    const tabs = (await chrome.tabs.query({})).filter((t) =>
      t.url?.startsWith(url),
    );
    const ids = await Promise.all(
      tabs.map((t) => chrome.processes.getProcessIdForTab(t.id)),
    );
    return ids.length === 2 && ids[0] === ids[1];
  }, url);
  report.shared = shared;
  if (shared)
    await block
      .getByText(/processos compartilhados/)
      .waitFor({ timeout: 10000 });
  const worker = ctx.serviceWorkers().find((w) => w.url().startsWith(origin));
  assert(worker);
  await p.bringToFront();
  await worker.evaluate(() => {
    globalThis.realNow = Date.now;
    Date.now = () => globalThis.realNow() + 3 * 60000;
  });
  await p.evaluate(async () => {
    const { prefs } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({ prefs: { ...prefs, ramLimit: 1 } });
  });
  const sweep = () =>
    p.evaluate(() => chrome.runtime.sendMessage({ cmd: "sweep" }));
  if (shared) {
    assert.equal(await sweep(), 0);
    report.preservedShared = true;
    await second.close();
    await p.waitForTimeout(700);
  }
  assert.equal(await sweep(), shared ? 1 : 2);
  report.discarded = true;
  await worker.evaluate(() => {
    Date.now = globalThis.realNow;
    delete globalThis.realNow;
  });
  await toggle.click();
  await until(
    p,
    async () => !(await chrome.storage.local.get("prefs")).prefs?.monitor,
  );
  if (headed) {
    await until(
      p,
      async () =>
        !(await chrome.permissions.contains({ permissions: ["processes"] })),
    );
    report.revoked = true;
  }
  report.ok = true;
} finally {
  await ctx?.close();
  server.close();
  if (variant)
    fs.rmSync(variant, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 300,
    });
  console.log(report);
  fs.writeFileSync("artifacts/processes.json", JSON.stringify(report, null, 2));
}
