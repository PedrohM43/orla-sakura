// Inspect the sandbox of an isolated test browser. Restrict the report to
// booleans and Chromium's categories. Never copy paths, PIDs or command lines.
import assert from "node:assert/strict";
import fs from "node:fs";
import { browser, origin } from "./browser.mjs";

const { ctx, page } = await browser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const data = {
  platform: process.platform,
  version: ctx.browser().version(),
  date: new Date().toISOString(),
  mode: "Chromium headless, fresh profile",
};
try {
  await page.waitForURL(origin + "index.html");
  await page.locator("main").waitFor();
  const diagnostic = await ctx.newPage();
  await diagnostic.goto("chrome://version/");
  const flags = await diagnostic.locator("#command_line").evaluate((el) => {
    const cmd = el.textContent.split(/\s+/);
    return {
      sitePerProcess: cmd.includes("--site-per-process"),
      noSandbox: cmd.includes("--no-sandbox"),
      disabledWebSecurity: cmd.includes("--disable-web-security"),
      singleProcess: cmd.includes("--single-process"),
    };
  });
  data.flags = flags;
  assert.deepEqual(flags, {
    sitePerProcess: true,
    noSandbox: false,
    disabledWebSecurity: false,
    singleProcess: false,
  });
  await diagnostic.goto("chrome://process-internals/");
  await diagnostic.waitForFunction(() =>
    document.getElementById("isolation-mode")?.textContent.trim(),
  );
  data.siteIsolation = (
    await diagnostic.locator("#isolation-mode").textContent()
  ).trim();
  assert.match(data.siteIsolation, /site per process/i);
  await diagnostic.goto("chrome://sandbox/");
  if (process.platform === "win32") {
    await diagnostic.waitForFunction(() => {
      const rows = Array.from(document.querySelectorAll("#sandbox-status tr"));
      return (
        rows.some((r) => r.cells[1]?.textContent === "Renderer") &&
        rows.some((r) => r.cells[2]?.textContent === "Network Service")
      );
    });
    data.windows = await diagnostic.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll("#sandbox-status tr"),
        (tr) => Array.from(tr.cells, (cell) => cell.textContent.trim()),
      );
      const renders = rows.filter((r) => r[1] === "Renderer");
      const service = (name) =>
        rows.find((r) => r[2] === name)?.[3] || "Unknown";
      return {
        renderers: renders.length,
        allLockdown: renders.every(
          (r) => r[3] === "Renderer" && r[4] === "Lockdown",
        ),
        allUntrusted: renders.every((r) => r[5].startsWith("S-1-16-0 ")),
        network: service("Network Service"),
        storage: service("Storage Service"),
        gpu: service("GPU"),
      };
    });
    assert(
      data.windows.renderers > 0 &&
        data.windows.allLockdown &&
        data.windows.allUntrusted,
    );
    if (["Not Sandboxed", "Unknown"].includes(data.windows.network))
      data.limitation = "O serviço de rede não confirmou sandbox próprio.";
  } else if (process.platform === "linux") {
    await diagnostic.waitForFunction(() =>
      document.getElementById("evaluation")?.textContent.trim(),
    );
    data.linux = await diagnostic.evaluate(() => {
      const rows = Array.from(
        document.querySelectorAll("#sandbox-status tr"),
        (tr) => Array.from(tr.cells, (cell) => cell.textContent.trim()),
      );
      const read = (name) =>
        rows.find((r) => r[0].startsWith(name))?.[1] || "Unknown";
      return {
        adequate:
          document.querySelector("#evaluation").textContent.trim() ===
          "You are adequately sandboxed.",
        firstLayer: read("Layer 1"),
        pidNamespaces: read("PID namespaces"),
        networkNamespaces: read("Network namespaces"),
        seccomp: read("Seccomp-BPF sandbox"),
        tsync: read("Seccomp-BPF sandbox supports TSYNC"),
      };
    });
    assert(data.linux.adequate && data.linux.seccomp === "Yes");
  } else {
    throw Error("Use Windows or desktop Linux");
  }
  data.rendererChecksPassed = true;
  console.log(data);
} finally {
  await ctx.close();
  fs.writeFileSync(
    "artifacts/sandbox.json",
    JSON.stringify(data, null, 2) + "\n",
  );
}
