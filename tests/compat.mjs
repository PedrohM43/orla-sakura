import { until } from "./until.mjs";
// Domain sample from the worldwide November 2026 ranking, read on 2026-12-27.
// https://www.similarweb.com/blog/research/market-research/most-visited-websites/
import { browser, ext } from "./browser.mjs";
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { top, online } from "./public-sample.mjs";
const { ctx, page } = await browser({
  args: ["--mute-audio", "--autoplay-policy=user-gesture-required"],
});
const out = {
  testedAt: new Date().toISOString(),
  version: ctx.browser().version(),
  offline: [],
  online: [],
};
const save = () =>
  fs.writeFileSync(
    process.argv.includes("--online")
      ? "artifacts/compat.json"
      : "artifacts/compat-offline.json",
    JSON.stringify(out, null, 2),
  );
try {
  await until(
    page,
    async () =>
      (await chrome.storage.local.get("policyError")).policyError === "",
  );
  out.offline = await page.evaluate(
    async (domains) =>
      Promise.all(
        domains.map(async (domain) => {
          const { matchedRules } =
            await chrome.declarativeNetRequest.testMatchOutcome({
              url: "https://" + domain + "/",
              type: "main_frame",
              method: "get",
            });
          return { domain, matchedRules };
        }),
      ),
    top,
  );
  // Simulated main-frame decisions are independent of any public page visit.
  // Require the two locally shipped privacy headers and reject unexpected
  // matches, including a new block or redirect introduced by a list refresh.
  const base = JSON.parse(fs.readFileSync(path.join(ext, "rules/base.json")));
  const header = base.find(
    (r) =>
      r.action.type === "modifyHeaders" &&
      ["sec-gpc", "dnt"].every((h) =>
        r.action.requestHeaders?.some(
          (v) => v.header === h && v.operation === "set" && v.value === "1",
        ),
      ),
  );
  const allowed = out.offline.filter(
    ({ matchedRules: rules }) =>
      header &&
      rules.length === 1 &&
      rules[0].rulesetId === "base" &&
      rules[0].ruleId === header.id,
  );
  out.offlineSummary = {
    distinctSites: new Set(out.offline.map((r) => r.domain)).size,
    privacyHeadersOnly: allowed.length,
    other: out.offline.filter((r) => !allowed.includes(r)).map((r) => r.domain),
  };
  if (!process.argv.includes("--retry") && !process.argv.includes("--online"))
    save();
  assert.equal(out.offlineSummary.distinctSites, 50);
  assert.equal(allowed.length, 50, JSON.stringify(out.offlineSummary));
  console.log("OK 50 origens simuladas, apenas os cabeçalhos esperados");
  if (process.argv.includes("--online")) {
    const retry = process.argv.includes("--retry");
    if (retry)
      out.online = JSON.parse(fs.readFileSync("artifacts/compat.json")).online;
    const skip = new Set((process.env.ORLA_SKIP || "").split(","));
    const todo = retry
      ? out.online
          .filter(
            (x) =>
              x.result === "inconclusive" ||
              x.error?.includes("Execution context was destroyed"),
          )
          .map((x) => x.domain)
      : online.filter((domain) => !skip.has(domain));
    const visit = async () => {
      while (todo.length) {
        const domain = todo.shift();
        const p = await ctx.newPage();
        p.on("download", (item) => item.cancel().catch(() => {}));
        p.on("dialog", (d) => d.dismiss().catch(() => {}));
        p.on("popup", (t) => t.close().catch(() => {}));
        let row = { domain };
        try {
          const r = await p.goto("https://" + domain + "/", {
            timeout: 20000,
            waitUntil: "domcontentloaded",
          });
          row.status = r?.status();
          await p.waitForTimeout(retry ? 10000 : 4500);
          await p.bringToFront();
          await p.waitForTimeout(750);
          const data = await p.evaluate(() => ({
            size: document.body?.innerText.trim().length || 0,
            links: document.links.length,
            paint: !!performance.getEntriesByName("first-contentful-paint")
              .length,
            challenge:
              /just a moment|access denied|verify you are human|unusual traffic|verify you're human|attention required|captcha|are you a robot|security check|error \d{3}|temporarily unavailable|verifique se você é humano/i.test(
                document.title + " " + document.body?.innerText.slice(0, 400),
              ),
          }));
          Object.assign(row, data);
          row.result = !r?.ok()
            ? "http"
            : data.challenge
              ? "challenge"
              : data.size < 30 || !data.paint
                ? "inconclusive"
                : "rendered";
        } catch (e) {
          row.result = "error";
          row.error = String(e.message).split("\n")[0].slice(0, 110);
        } finally {
          await p.close().catch(() => {});
        }
        if (retry) {
          const index = out.online.findIndex((x) => x.domain === domain);
          row.first = out.online[index];
          out.online[index] = row;
        } else out.online.push(row);
        save();
        console.log(out.online.length, domain, row.result);
      }
    };
    await Promise.all([visit(), visit()]);
  }
} finally {
  await ctx.close();
}
