import { browser, ext, origin } from "./browser.mjs";
import { until } from "./until.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import fs from "node:fs";
import path from "node:path";

// Distinct .test sites share a loopback fixture. A real request, execution in
// the frame and matching in the declarative engine are separate observations.
const allow = "favorito.orla.test";
const outside = "outra.ilha.test";
const tracker = "ads.orla.test";
const received = [];
const root = (host) => "http://" + host + ":" + server.address().port;
const server = createServer((req, res) => {
  const url = new URL(req.url, root(allow));
  const script = url.pathname === "/probe.js";
  res.writeHead(200, {
    "cache-control": "no-store",
    "content-type": script ? "text/javascript" : "text/html;charset=utf-8",
  });
  if (script) {
    received.push(url.search);
    res.end("window.executions = (window.executions || 0) + 1;");
    return;
  }
  const frame = url.pathname === "/parent";
  const child =
    req.headers.host === new URL(root(allow)).host ? outside : allow;
  res.end(
    "<!doctype html><title>Orla</title>" +
      (frame
        ? `<iframe src="${root(child)}/child${url.search}"></iframe>`
        : `<script src="${root(tracker)}/probe.js${url.search}"></script>`),
  );
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { ctx, page } = await browser({
  args: [
    "--host-resolver-rules=MAP *.orla.test 127.0.0.1,MAP *.ilha.test 127.0.0.1",
  ],
});
const report = { version: ctx.browser().version(), visits: [], changes: [] };
const configure = async (mode, trusted, blocked = []) => {
  await page.evaluate(
    async (patch) => {
      const { prefs = {} } = await chrome.storage.local.get("prefs");
      await chrome.storage.local.set({
        policyError: "pending",
        prefs: { ...prefs, ...patch },
      });
    },
    { mode, trusted, blocked },
  );
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError !== "pending",
  );
  const state = await page.evaluate(async () => ({
    error: (await chrome.storage.local.get("policyError")).policyError,
    rules: await chrome.declarativeNetRequest.getDynamicRules(),
    enabled: await chrome.declarativeNetRequest.getEnabledRulesets(),
  }));
  assert.equal(state.error, "");
  assert.equal(state.enabled.includes("strict"), mode !== "standard");
  assert.equal(state.enabled.includes("aggressive"), mode === "aggressive");
  const rule = state.rules.find((r) => r.id === 1);
  assert.deepEqual(rule?.condition.topDomains || [], trusted);
  assert.equal(rule?.action.type, trusted.length ? "allow" : undefined);
  assert.deepEqual(
    state.rules.find((r) => r.id === 2)?.condition.requestDomains || [],
    blocked,
  );
  report.changes.push({
    mode,
    trusted: trusted.length,
    blocked: blocked.length,
  });
};
try {
  await page.waitForURL(origin + "index.html");
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  const tab = await ctx.newPage();
  let sequence = 0;
  const visit = async (host, expected, frame = false) => {
    const key = "?probe=" + ++sequence;
    await tab.goto(root(host) + (frame ? "/parent" : "/top") + key);
    const target = frame
      ? tab.frames().find((f) => f.url().includes("/child?"))
      : tab.mainFrame();
    assert(target, "Missing child frame");
    const executed = await target.evaluate(() => window.executions || 0);
    const hits = received.filter((query) => query === key).length;
    report.visits.push({ host, frame, expected, hits, executed });
    assert.equal(
      hits,
      Number(expected),
      "Unexpected server request on " + host + key,
    );
    assert.equal(
      executed,
      Number(expected),
      "Unexpected script result on " + host + key,
    );
  };
  await configure("standard", [allow]);
  await visit(allow, true, true);
  await visit(outside, false, true);
  console.log("OK Dois iframes de sites diferentes obedecem ao site principal");
  for (const [mode, cycles] of [
    ["standard", 4],
    ["strict", 3],
    ["aggressive", 3],
  ]) {
    if (mode !== "standard") await configure(mode, [allow]);
    for (let n = 0; n < cycles; n++) {
      await visit(allow, true);
      await visit(outside, false);
      await visit("sub." + allow, true);
    }
    console.log("OK", mode, cycles, "ciclos de navegação na mesma aba");
  }
  // Ask only the local ruleset simulator. Do not request a real threat URL.
  const threat = JSON.parse(
    fs.readFileSync(path.join(ext, "rules/threat.json")),
  )[0].condition.requestDomains[0];
  report.threatWon = await page.evaluate(
    async ({ threat, topUrl }) => {
      const matched = await chrome.declarativeNetRequest.testMatchOutcome({
        url: "https://" + threat + "/example.js",
        topUrl,
        initiator: topUrl,
        type: "script",
        method: "get",
      });
      return (
        matched.matchedRules.some((r) => r.rulesetId === "threat") &&
        !matched.matchedRules.some(
          (r) => r.rulesetId === "_dynamic" && r.ruleId === 1,
        )
      );
    },
    { threat, topUrl: root(allow) },
  );
  assert.equal(report.threatWon, true);
  const live = async (expected) => {
    const key = "?probe=" + ++sequence;
    const loaded = await tab.evaluate(
      (src) =>
        new Promise((resolve) => {
          const el = document.createElement("script");
          el.src = src;
          el.onload = () => resolve(true);
          el.onerror = () => resolve(false);
          document.head.append(el);
        }),
      root(tracker) + "/probe.js" + key,
    );
    assert.equal(loaded, expected);
    assert.equal(
      received.filter((query) => query === key).length,
      Number(expected),
    );
  };
  await configure("aggressive", [allow], [tracker]);
  await live(false);
  await configure("aggressive", [allow]);
  await live(true);
  await configure("aggressive", []);
  await live(false);
  assert.equal(await tab.evaluate(() => window.executions), 2);
  report.liveReconfiguration = true;
  console.log(
    "OK Ameaça, bloqueio manual, liberação e revogação sem recarregar",
  );
  report.ok = true;
} finally {
  fs.writeFileSync(
    "artifacts/exceptions.json",
    JSON.stringify(report, null, 2),
  );
  await ctx.close();
  server.close();
}
