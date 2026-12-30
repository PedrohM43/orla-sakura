// Called by shield-compare.py on pinned, inert rules. This stratified sample
// is drawn from the reference itself. It does not measure ad removals on live sites.
import { browser, origin, ext } from "./browser.mjs";
import { top } from "./public-sample.mjs";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const [, , ref, release, digest] = process.argv;
assert(ref && release && digest, "Use python tests/shield-compare.py <ZIP>");
const from = (f) => JSON.parse(fs.readFileSync(f));
const groups = ["easylist", "easyprivacy", "pgl", "ublock-filters", "spa-1"];
const data = [];
for (const id of groups) {
  const names = Array.from(
    new Set(
      from(path.join(ref, id + ".json"))
        .filter(
          (r) =>
            r.action.type === "block" && Object.keys(r.condition).length === 1,
        )
        .flatMap((r) => r.condition.requestDomains || []),
    ),
  ).sort();
  const n = Math.min(500, names.length);
  for (let i = 0; i < n; i++)
    data.push({
      group: id,
      request: {
        type: "script",
        url:
          "https://" +
          names[Math.floor((i * names.length) / n)] +
          "/orla-static.js",
        initiator: "https://leitura.orla.test",
        method: "get",
      },
    });
}
const candidates = data.length;
const uniqueHosts = new Set(
  data.map((row) => new URL(row.request.url).hostname),
).size;
assert.equal(candidates, 2092);
for (const domain of top)
  data.push({
    group: "navegacao",
    request: {
      type: "main_frame",
      url: "https://" + domain + "/",
      method: "get",
    },
  });
for (const [type, url, initiator] of [
  ["script", "www.youtube.com/s/player/test/base.js", "www.youtube.com"],
  ["media", "r2.googlevideo.com/videoplayback", "www.youtube.com"],
  ["image", "i.ytimg.com/vi/local/default.jpg", "www.youtube.com"],
  ["script", "connect.facebook.net/pt_BR/sdk.js", "www.instagram.com"],
  ["xmlhttprequest", "www.instagram.com/accounts/login/", "www.instagram.com"],
  ["image", "static.xx.fbcdn.net/rsrc.php", "www.facebook.com"],
  ["script", "web.whatsapp.com/local.js", "web.whatsapp.com"],
  ["script", "muse.ai/app.js", "muse.ai"],
  ["script", "cdn.jsdelivr.net/npm/react/index.js", "leitura.orla.test"],
  ["stylesheet", "fonts.googleapis.com/css2?family=Inter", "leitura.orla.test"],
  ["image", "i0.wp.com/media/capa.jpg", "blog.orla.test"],
  ["script", "www.google.com/recaptcha/api.js", "site.orla.test"],
])
  data.push({
    group: "controle",
    request: {
      type,
      url: "https://" + url,
      initiator: "https://" + initiator,
      method: "get",
    },
  });
async function inspect(folder) {
  const manifest = from(path.join(folder, "manifest.json"));
  const rules = Object.fromEntries(
    manifest.declarative_net_request.rule_resources
      .filter((r) => r.enabled)
      .map((r) => [
        r.id,
        new Set(
          from(path.join(folder, r.path))
            .filter((x) => x.action.type === "block")
            .map((x) => x.id),
        ),
      ]),
  );
  const { ctx, page } = await browser({
    extension: folder,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  try {
    await page.waitForURL(
      folder === ref
        ? /^chrome-extension:\/\/[^/]+\/test.html/
        : origin + "index.html",
      { timeout: 10000 },
    );
    const t0 = performance.now();
    for (;;) {
      const state = await page.evaluate(async () => {
        const d = chrome.declarativeNetRequest;
        return [
          await d.getEnabledRulesets(),
          (
            await d.testMatchOutcome({
              url: "https://doubleclick.net/orla.js",
              initiator: "https://leitura.orla.test",
              type: "script",
              method: "get",
            })
          ).matchedRules,
        ];
      });
      if (
        state[0].length === Object.keys(rules).length &&
        state[1].some((r) => rules[r.rulesetId]?.has(r.ruleId))
      )
        break;
      if (performance.now() - t0 > 12000)
        throw Error("Control failed " + JSON.stringify(state));
      await page.waitForTimeout(100);
    }

    const all = [];
    for (let n = 0; n < data.length; n += 100) {
      const batch = await page.evaluate(
        async (rows) =>
          Promise.all(
            rows.map(
              async (row) =>
                (
                  await chrome.declarativeNetRequest.testMatchOutcome(
                    row.request,
                  )
                ).matchedRules,
            ),
          ),
        data.slice(n, n + 100),
      );
      all.push(
        ...batch.map((matches) =>
          matches.some((r) => rules[r.rulesetId]?.has(r.ruleId)),
        ),
      );
    }
    const count = (rows) =>
      Object.fromEntries(
        [...groups, "navegacao", "controle"].map((g) => [
          g,
          rows.filter((v, i) => v && data[i].group === g).length,
        ]),
      );
    const controls = data
      .filter(
        (row, i) => all[i] && ["navegacao", "controle"].includes(row.group),
      )
      .map((x) => x.request.url);

    assert.equal(controls.length, 0, "Amostra de controle bloqueada");
    const reports = {
      version: folder === ref ? release : manifest.version,
      blocked: count(all),
      total: all.filter(Boolean).length,
      browser: ctx.browser().version(),
    };
    return { reports, all };
  } finally {
    await ctx.close();
  }
}

const expected = await inspect(ref);
assert.equal(
  expected.reports.total,
  candidates,
  "A referência deve bloquear toda a sua amostra.",
);
const before = process.env.ORLA_PREVIOUS_EXTENSION;
const baseline = before ? await inspect(path.resolve(before)) : null;
const actual = await inspect(ext);
const report = {
  method:
    "synthetic static block/allow rules, 500 evenly spaced domains per group or all if smaller",
  release,
  archiveSha256: digest,
  candidates,
  uniqueHosts,
  controls: data.length - candidates,
  reference: expected.reports,
  previous: baseline?.reports,
  orla: actual.reports,
  agreements: actual.all.filter(
    (value, i) => value === expected.all[i] && i < candidates,
  ).length,
};
console.log(JSON.stringify(report, null, 2));
