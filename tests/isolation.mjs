import { until } from "./until.mjs";
/** Three synthetic registrable domains all resolve to the local fixture.
 * The report contains no browsing history and no raw sandbox diagnostics.
 */
import { browser, origin } from "./browser.mjs";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import fs from "node:fs";
let css = 0;
const server = createServer((req, res) => {
  const domain = req.headers.host.split(":")[0];
  if (req.url === "/shared.css") {
    css++;
    res.writeHead(200, {
      "content-type": "text/css",
      "cache-control": "public, max-age=3600",
      "timing-allow-origin": "*",
    });
    res.end("body{color:rgb(24, 25, 26)}");
    return;
  }
  if (req.url === "/favicon.ico") {
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(200, {
    "content-type": "text/html",
    "cache-control": "no-store",
  });
  if (domain === "third.test") {
    res.end(
      "<!doctype html><title>Frame local</title><div id=child>Teste de estado</div>",
    );
  } else {
    const cdn = "http://third.test:" + server.address().port;
    res.end(
      '<!doctype html><link rel="stylesheet" href="' +
        cdn +
        '/shared.css"><title>Orla / ' +
        domain +
        '</title><iframe src="' +
        cdn +
        '/frame"></iframe>',
    );
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { ctx, page } = await browser({
  args: ["--host-resolver-rules=MAP *.test 127.0.0.1"],
});
const report = {
  version: ctx.browser().version(),
  cacheLoads: [],
  storage: [],
  crossSiteIframeProcess: [],
};
const api = await ctx.browser().newBrowserCDPSession();
try {
  await page.waitForURL(origin + "index.html");
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const web = await ctx.newPage();
  for (const [domain, index] of [
    ["first", 1],
    ["first", 2],
    ["second", 3],
    ["second", 4],
  ]) {
    await web.goto(
      "http://" + domain + ".test:" + server.address().port + "/view" + index,
    );
    const frame = web.frames().find((f) => f.url().includes("third.test:"));
    assert(frame, "Child frame missing");
    assert.equal(
      await web.evaluate(() => getComputedStyle(document.body).color),
      "rgb(24, 25, 26)",
    );
    await frame.locator("#child").waitFor();
    report.storage.push(
      await frame.evaluate(() => {
        try {
          const state = localStorage.getItem("test");
          localStorage.setItem("test", "set");
          return state === "set" ? "retained" : "empty";
        } catch (e) {
          if (e.name === "SecurityError") return "denied";
          throw e;
        }
      }),
    );
    const { targetInfos } = await api.send("Target.getTargets");
    report.crossSiteIframeProcess.push(
      targetInfos.some(
        (t) => t.type === "iframe" && t.url.startsWith("http://third.test:"),
      ),
    );
    report.cacheLoads.push(css);
  }
  assert.deepEqual(
    report.cacheLoads,
    [1, 1, 2, 2],
    "O cache de recurso não foi separado ou não houve acerto local",
  );
  assert(
    report.crossSiteIframeProcess.every(Boolean),
    "Frame de outro site não apareceu como alvo isolado",
  );
  assert(["empty", "denied"].includes(report.storage[0]));
  assert(["empty", "denied"].includes(report.storage[2]));
  report.ok = true;
} finally {
  console.log(report);
  fs.writeFileSync("artifacts/isolation.json", JSON.stringify(report, null, 2));
  await ctx.close();
  server.close();
}
