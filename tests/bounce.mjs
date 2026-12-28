import { until } from "./until.mjs";
/** Local A -> B -> C -> D bounce test. Only test-domain cookies are created. */
import { browser, origin } from "./browser.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
const server = createServer((req, res) => {
  const domain = req.headers.host.split(":")[0],
    port = server.address().port;
  if (req.url !== "/") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (domain === "hop.test") {
    res.writeHead(302, {
      Location: "http://finish.test:" + port + "/",
      "Set-Cookie": "orla_hop=1; Path=/; Max-Age=7200",
      "cache-control": "no-store",
    });
    res.end();
    return;
  }
  res.writeHead(200, {
    "cache-control": "no-store",
    "content-type": "text/html",
    "Set-Cookie": "orla_regular=1; Path=/; Max-Age=7200",
  });
  res.end(
    '<!doctype html><title>Orla</title><a href="http://' +
      (domain === "begin.test" ? "hop" : "end") +
      ".test:" +
      port +
      '/">Continuar</a>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { ctx, page } = await browser({
  args: ["--host-resolver-rules=MAP *.test 127.0.0.1"],
});
const report = {
  version: ctx.browser().version(),
  trigger: "Storage.runBounceTrackingMitigations",
  observed: false,
};
try {
  await page.waitForURL(origin + "index.html");
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const web = await ctx.newPage();
  const api = await ctx.newCDPSession(web);
  await web.goto("http://begin.test:" + server.address().port + "/");
  await web.getByText("Continuar").click();
  await web.waitForURL(/finish\.test/);
  const has = async (name) =>
    (await ctx.cookies()).some((c) => c.domain === name + ".test");
  report.initialCookie = await has("hop");
  assert(report.initialCookie);
  await web.getByText("Continuar").click();
  await web.waitForURL(/end\.test/);
  // The redirect chain is committed asynchronously. A single fixed delay
  // intermittently checked before the mitigator knew about the cookie.
  const started = performance.now();
  report.attempts = [];
  report.deletedHop = false;
  report.clearedCookie = false;
  for (const delay of [4200, 2000, 4000, 6500]) {
    await web.waitForTimeout(delay);
    const { deletedSites } = await api.send(report.trigger);
    const matched = deletedSites.includes("hop.test");
    report.deletedHop ||= matched;
    report.clearedCookie = !(await has("hop"));
    report.attempts.push({
      elapsedMs: Math.round(performance.now() - started),
      matched,
      cleared: report.clearedCookie,
    });
    if (report.clearedCookie) break;
  }
  report.retainedStart = await has("begin");
  report.observed =
    report.deletedHop && report.clearedCookie && report.retainedStart;
  assert(report.observed, "Could not confirm bounce mitigation.");
} finally {
  console.log(report);
  fs.writeFileSync("artifacts/bounce.json", JSON.stringify(report, null, 2));
  await ctx.close();
  server.close();
}
