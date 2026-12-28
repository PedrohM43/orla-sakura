// Only inside the isolated network prepared by loopback-local.py.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { engine, flags } from "./browser.mjs";

assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0);
const home = process.env.HOME;
assert(path.basename(home).startsWith("orla-loopback-"));
assert(process.env.ORLA_OUTER_net);
assert.notEqual(
  fs.readlinkSync("/proc/self/ns/net"),
  process.env.ORLA_OUTER_net,
);
assert.match(fs.readFileSync("/proc/self/status", "utf8"), /^CapEff:\s+0+$/m);
assert.deepEqual(Object.keys(os.networkInterfaces()).sort(), [
  "lo",
  "orlatest",
]);
assert(flags.includes("--disable-background-networking"));

async function trial(host, control) {
  const profile = path.join(home, host);
  fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
  fs.copyFileSync(
    "core/preferences.json",
    path.join(profile, "Default/Preferences"),
  );
  fs.copyFileSync("core/local-state.json", path.join(profile, "Local State"));
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: engine,
    chromiumSandbox: true,
    headless: true,
    ignoreDefaultArgs: true,
    acceptDownloads: false,
    timeout: 90000,
    args: [
      ...flags,
      "--user-data-dir=" + profile,
      "--headless",
      "--remote-debugging-pipe",
      "--no-proxy-server",
      "--log-net-log=" + path.join(home, host + ".json"),
      "about:blank",
    ],
  });
  try {
    const page = context.pages()[0];
    if (control) {
      // The supervisor has bound this port without listen() in the private
      // documentation subnet. There is no HTTP server or forwarding route.
      const port = Number(process.env.ORLA_CONTROL_PORT);
      assert(Number.isInteger(port) && port > 0 && port <= 65535);
      await assert.rejects(
        page.goto(`https://${host}:${port}/control`, { timeout: 45000 }),
        /net::ERR_CONNECTION_REFUSED/,
      );
      return;
    }
    const server = http.createServer((req, res) => {
      if (req.url !== "/local") return res.writeHead(404).end();
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(`<link rel="icon" href="data:,"><title>Orla ${host}</title>`);
    });
    server.listen({ host, port: 0, ipv6Only: net.isIPv6(host) });
    await once(server, "listening");
    try {
      const authority = net.isIPv6(host) ? `[${host}]` : host;
      const url = `http://${authority}:${server.address().port}/local`;
      const response = await page.goto(url, { timeout: 45000 });
      assert.equal(response.status(), 200);
      assert.equal(response.url(), url);
      assert.equal(
        (await response.serverAddr()).ipAddress.replace(/^\[|\]$/g, ""),
        host,
      );
      assert.equal(await page.title(), "Orla " + host);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  } finally {
    await context.close();
  }
}

for (const host of ["127.0.0.1", "127.0.0.2", "::1", "192.0.2.80"]) {
  await trial(host, host === "192.0.2.80");
  console.log("OK", host);
}
