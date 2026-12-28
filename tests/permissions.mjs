import { until } from "./until.mjs";
import assert from "node:assert/strict";
import { browser, origin } from "./browser.mjs";
import fs from "node:fs";
const { page: p, ctx } = await browser();
const site = "https://example.org";
const kinds = [
  "camera",
  "microphone",
  "location",
  "clipboard",
  "notifications",
];
const report = { version: ctx.browser().version(), results: [] };
try {
  await p.waitForURL(origin + "index.html");
  const btn = (name) => p.getByRole("button", { name, exact: true }).first();
  await btn("Proteção ativa").click();
  await btn("Permissões por site").click();
  const get = (kind, url = site) =>
    p.evaluate(
      async ([kind, url]) =>
        (await chrome.contentSettings[kind].get({ primaryUrl: url })).setting,
      [kind, url],
    );
  const before = await Promise.all(kinds.map((k) => get(k)));
  await p.getByLabel("Site HTTPS").fill("https://example.org/a?id=secret");
  await btn("Aplicar regra").click();
  await p.getByText("Regras ativas (1)").waitFor();
  await until(
    p,
    async () =>
      (
        await chrome.contentSettings.camera.get({
          primaryUrl: "https://example.org",
        })
      ).setting === "block",
  );
  assert.equal(await get("camera"), "block");
  assert.equal(await get("camera", "https://example.org:8888"), before[0]);
  assert.equal(await get("camera", "https://other.example.org"), before[0]);
  const edit = (add) =>
    p.evaluate(
      (add) => chrome.runtime.sendMessage({ cmd: "permission", edit: { add } }),
      add,
    );
  for (const kind of kinds.slice(1)) {
    const res = await edit({ site, kind, minutes: 15, action: "block" });
    assert(res?.ok, res?.error);
    assert.equal(await get(kind), "block");
  }
  for (const add of [
    { site, kind: "camera", minutes: 15, action: "allow" },
    {
      site: "http://example.org",
      kind: "location",
      minutes: 15,
      action: "ask",
    },
    { site: "*.example.org", kind: "location", minutes: 15, action: "block" },
  ])
    assert.equal((await edit(add)).ok, false);
  const rules = await p.evaluate(
    async () =>
      (await chrome.storage.local.get("temporaryRules")).temporaryRules,
  );
  assert.equal(rules.length, 5);
  assert(!JSON.stringify(rules).includes("secret"));
  await p.screenshot({
    path: "artifacts/permissions.png",
    animations: "disabled",
  });
  assert(await p.evaluate(() => chrome.alarms.get("orla-expire")));
  await p.evaluate(async (rules) => {
    await chrome.storage.local.set({
      temporaryRules: rules.map((r) => ({ ...r, until: Date.now() - 500 })),
    });
    await chrome.alarms.create("orla-expire", { when: Date.now() + 250 });
  }, rules);
  await until(
    p,
    async () =>
      (await chrome.storage.local.get("temporaryRules")).temporaryRules
        .length === 0,
  );
  await until(
    p,
    async ({ before, kinds, site }) =>
      (
        await Promise.all(
          kinds.map((k) => chrome.contentSettings[k].get({ primaryUrl: site })),
        )
      ).every((c, i) => c.setting === before[i]),
    { before, kinds, site },
  );
  report.results = kinds.map((k, i) => ({
    kind: k,
    initial: before[i],
    blocked: true,
    restored: true,
  }));
  report.ok = true;
  console.log(
    "OK 5 permissões por origem, sem acesso automático, remoção ao expirar",
  );
} finally {
  fs.writeFileSync(
    "artifacts/permissions.json",
    JSON.stringify(report, null, 2),
  );
  await ctx.close();
}
