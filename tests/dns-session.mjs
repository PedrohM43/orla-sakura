// Run only inside tests/dns-local.py's private Linux network and temporary profile.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { chromium } from "playwright-core";

const tmp = process.env.ORLA_DNS_ROOT;
assert(tmp && path.basename(tmp).startsWith("orla-dns-"));
assert.equal(process.platform, "linux");
assert.notEqual(process.getuid(), 0);
assert.notEqual(
  fs.readlinkSync("/proc/self/ns/net"),
  process.env.ORLA_OUTER_net,
);
assert.match(fs.readFileSync("/proc/self/status", "utf8"), /^CapEff:\s+0+$/m);
assert.deepEqual(Object.keys(os.networkInterfaces()).sort(), [
  "lo",
  "orlatest",
]);
const { cases, port, secure } = JSON.parse(
  fs.readFileSync(path.join(tmp, "input.json")),
);
assert.equal(typeof secure, "boolean");
const profile = path.join(tmp, "profile");
fs.mkdirSync(profile);
fs.writeFileSync(
  path.join(profile, "Local State"),
  JSON.stringify({
    async_dns: { enabled: true },
    dns_over_https: secure
      ? { mode: "secure", templates: "https://192.0.2.53/dns-query" }
      : { mode: "off" },
  }),
);
const ctx = await chromium.launchPersistentContext(profile, {
  executablePath: process.env.ORLA_ENGINE,
  chromiumSandbox: true,
  headless: true,
  timeout: 90000,
  args: [
    "--no-proxy-server",
    "--site-per-process",
    "--log-net-log=" + path.join(tmp, "netlog.json"),
  ],
});
const rows = [];
try {
  for (const host of cases) {
    assert(/^[a-z]+\.orla\.test$/.test(host));
    const page = await ctx.newPage();
    let status = 0;
    let fail = "";
    try {
      const res = await page.goto("http://" + host + ":" + port + "/fixture", {
        timeout: 45000,
        waitUntil: "domcontentloaded",
      });
      status = res.status();
      assert.equal(await page.title(), "Ilha de teste");
    } catch (err) {
      fail = err.message.match(/net::ERR_[A-Z_]+/)?.[0] || "unexpected";
    }
    await page.close();
    rows.push({ host, status, error: fail });
  }
} finally {
  await ctx.close();
}
fs.writeFileSync(path.join(tmp, "output.json"), JSON.stringify(rows));
