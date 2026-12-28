// Inspect only the tested browser. Process identifiers, command lines, local
// paths, cookies and raw page contents are deliberately excluded from the report.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { browser, engine, flags, origin } from "./browser.mjs";

const probe = process.argv.includes("--probe");
const option = flags.findIndex((s) => s.startsWith("--enable-features="));
const enabled = (value) =>
  value?.split("=")[1]?.split(",").includes("NetworkServiceSandbox");
if (probe && !enabled(flags[option])) {
  assert(option >= 0);
  flags[option] += ",NetworkServiceSandbox";
}
const fileHash = async (file) => {
  const hash = createHash("sha256");
  for await (const block of fs.createReadStream(file)) hash.update(block);
  return hash.digest("hex");
};
const data = {
  platform: process.platform,
  date: new Date().toISOString(),
  probe,
  requested: enabled(flags[option]),
  flagsHash: await fileHash("core/flags.json"),
  engineHash: await fileHash(engine),
  scriptHash: await fileHash("tests/network-sandbox.mjs"),
  ok: false,
};
let served = 0;
const server = createServer((req, res) => {
  if (
    req.headers.host !== "127.0.0.1:" + server.address().port ||
    req.url !== "/local"
  ) {
    res.writeHead(404).end();
    return;
  }
  served++;
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "Set-Cookie": "fixture=uma; SameSite=Strict; Path=/",
  });
  res.end("<!doctype html><title>Enseada</title><body>Pronto</body>");
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

let ctx;
try {
  const session = await browser({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
  });
  ctx = session.ctx;
  await session.page.waitForURL(origin + "index.html");
  await session.page.locator("main").waitFor();
  const page = await ctx.newPage();
  const target = "http://127.0.0.1:" + server.address().port + "/local";
  const response = await page.goto(target);
  assert.equal(response.status(), 200);
  assert.equal(await page.title(), "Enseada");
  await page.reload();
  assert.equal(await page.evaluate(() => document.cookie), "fixture=uma");
  assert.equal(served, 2);
  data.httpResponses = served;
  data.cookieRead = true;
  data.version = ctx.browser().version();
  const api = await ctx.browser().newBrowserCDPSession();
  const { processInfo } = await api.send("SystemInfo.getProcessInfo");
  await page.goto("chrome://version/");
  data.feature = await page.locator("#command_line").evaluate((el) => {
    const args = el.textContent.split(/\s+/);
    const has = (prefix) =>
      args.some(
        (a) =>
          a.startsWith(prefix) &&
          a.split("=")[1]?.split(",").includes("NetworkServiceSandbox"),
      );
    return {
      enabled: has("--enable-features="),
      disabled: has("--disable-features="),
    };
  });
  const sampled = await api
    .send("Browser.getHistogram", {
      name: "Chrome.SystemNetworkContextManager.NetworkSandboxState",
    })
    .catch(() => null);
  if (sampled)
    data.states = sampled.histogram.buckets.map(({ low, count }) => [
      low,
      count,
    ]);
  console.log("Service", data.feature, data.states);
  if (process.platform === "win32") {
    await page.goto("chrome://sandbox/");
    await page.waitForFunction(() =>
      [...document.querySelectorAll("#sandbox-status tr")].some(
        (row) => row.cells[2]?.textContent.trim() === "Network Service",
      ),
    );
    data.windows = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("#sandbox-status tr")].filter(
        (row) => row.cells[2]?.textContent.trim() === "Network Service",
      );
      return {
        count: rows.length,
        sandbox: rows.map(
          (row) => row.cells[3]?.textContent.trim() || "Unknown",
        ),
      };
    });
    data.isolated =
      data.windows.count > 0 &&
      data.windows.sandbox.every((item) => item === "Network");
  } else if (process.platform === "linux") {
    const network = [];
    for (const proc of processInfo) {
      if (proc.type !== "network.mojom.NetworkService") continue;
      assert(Number.isSafeInteger(proc.id) && proc.id > 0);
      const dir = "/proc/" + proc.id;
      let args;
      try {
        args = fs
          .readFileSync(path.join(dir, "cmdline"), "utf8")
          .split(/[\s\0]+/);
      } catch (err) {
        if (err.code === "ENOENT") continue;
        throw err;
      }
      const status = fs.readFileSync(path.join(dir, "status"), "utf8");
      network.push({
        typed: args.includes("--service-sandbox-type=network"),
        seccomp: /^Seccomp:\s*2$/m.test(status),
        noNewPrivs: /^NoNewPrivs:\s*1$/m.test(status),
      });
    }
    data.linux = network;
    data.isolated =
      network.length > 0 &&
      network.every((row) => row.typed && row.seccomp && row.noNewPrivs);
  } else {
    throw Error("Use Windows or Linux");
  }
  console.log({
    platform: data.platform,
    probe,
    requested: data.requested,
    served,
    isolated: data.isolated,
    windows: data.windows,
    linux: data.linux,
  });
  if (data.requested)
    assert(data.isolated, "Network service sandbox not confirmed");
  data.ok = true;
} finally {
  await ctx?.close();
  server.close();
  fs.mkdirSync("artifacts", { recursive: true });
  fs.writeFileSync(
    "artifacts/network-sandbox" + (probe ? "-probe" : "") + ".json",
    JSON.stringify(data, null, 2) + "\n",
  );
}
