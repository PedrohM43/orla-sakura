// Disposable Chromium profile. No remote navigation, identity, or user data.
import { privateBrowser, privateWindow } from "./private-browser.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { origin } from "./browser.mjs";

const both = !process.argv.includes("--fallback");
const { ctx, page, close } = await privateBrowser({
  full: true,
  enableFull: both,
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const suffix = "exclusivo.privado.test";
const player = {
  videoDetails: { videoId: "orlaLocal01", title: "Aula de matemática" },
  playabilityStatus: { status: "OK" },
  streamingData: { adaptiveFormats: [{ itag: 140 }, { itag: 137 }] },
  captions: { language: "pt" },
};
const originStatus = async () =>
  await chrome.runtime.sendMessage({ cmd: "orla-ublock", action: "status" });
async function makeTab(home, url) {
  const opened = ctx.waitForEvent("page");
  const id = await home.evaluate(
    async () => (await chrome.tabs.create({ url: "about:blank" })).id,
  );
  const tab = await opened;
  await tab.route("https://**/*", async (route) => {
    const u = new URL(route.request().url());
    const data = {
      ...player,
      adPlacements: [{ at: 0 }],
      playerAds: [{}],
      adSlots: [1],
    };
    if (u.pathname.startsWith("/youtubei/"))
      return route.fulfill({ json: data });
    return route.fulfill({
      contentType: "text/html; charset=utf-8",
      body:
        "<!doctype html><title>Exemplo privado</title><script>var ytInitialPlayerResponse = " +
        JSON.stringify(data) +
        '; window.responseAtStart=structuredClone(ytInitialPlayerResponse)</script><body><article>Leitura</article><input type="text" aria-label="Rascunho"></body>',
    });
  });
  await tab.goto(url);
  return { tab, id };
}
const getRule = async (site) =>
  (await chrome.contentSettings.camera.get({ primaryUrl: site })).setting;
const keys = async () => {
  const db = await new Promise((ok, no) => {
    const req = indexedDB.open("orla-private-workspace", 1);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
  try {
    return await new Promise((ok, no) => {
      const q = db.transaction("data").objectStore("data").getAllKeys();
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
  } finally {
    db.close();
  }
};
try {
  const state = await until(page, async () => {
    const s = await chrome.runtime.sendMessage({
      cmd: "orla-ublock",
      action: "status",
    });
    return s?.ready && s.enabled && s;
  });
  assert.equal(state.incognitoAllowed, both);
  await until(
    page,
    async (full) =>
      (await chrome.declarativeNetRequest.getEnabledRulesets()).includes(
        "ads",
      ) === !full,
    both,
  );
  const secret = await privateWindow(ctx, page, false);
  const more = ctx.waitForEvent("page");
  await secret.evaluate(async () =>
    chrome.tabs.create({ windowId: (await chrome.windows.getCurrent()).id }),
  );
  const extra = await more;
  await extra.waitForURL(origin + "index.html**", { timeout: 13000 });
  assert.equal(
    await extra.evaluate(() => chrome.extension.inIncognitoContext),
    true,
  );
  await extra
    .getByRole("button", { name: "Orla Player", exact: true })
    .waitFor({ timeout: 8000 });
  await extra.close();
  if (both) {
    await page.bringToFront();
    const launched = ctx.waitForEvent("page", { timeout: 13000 });
    await page
      .getByRole("button", { name: "Nova janela anônima do Orla" })
      .click();
    const other = await launched;
    await other.waitForURL(origin + "index.html**");
    assert.equal(
      await other.evaluate(() => chrome.extension.inIncognitoContext),
      true,
    );
    await other.close();
  }
  await secret.bringToFront();
  const privateId = await secret.evaluate(
    async () => (await chrome.windows.getCurrent()).id,
  );
  await secret.getByText("Anônima", { exact: true }).first().waitFor();
  assert.equal(await secret.title(), "Guia anônima · Orla");
  if (both)
    await until(
      secret,
      async () =>
        (
          await chrome.runtime.sendMessage({
            cmd: "orla-ublock",
            action: "status",
          })
        )?.ready,
    );
  else assert.equal(await secret.evaluate(originStatus), null);
  assert.equal(
    await secret.evaluate(() =>
      chrome.runtime.sendMessage({ cmd: "clean", data: { history: true } }),
    ),
    false,
  );
  const site = "https://" + suffix;
  const original = await page.evaluate(getRule, site);
  const before = await secret.evaluate(getRule, site);
  assert.equal(before, "ask");
  const updated = await secret.evaluate(
    (site) =>
      chrome.runtime.sendMessage({
        cmd: "permission",
        edit: { add: { site, minutes: 15, action: "block", kind: "camera" } },
      }),
    site,
  );
  assert(updated.ok, JSON.stringify(updated));
  assert.equal(await secret.evaluate(getRule, site), "block");
  assert.equal(await page.evaluate(getRule, site), original);
  console.log("Guia anônima, limpeza protegida e regra temporária isolada OK");
  const { tab: a, id: target } = await makeTab(secret, site + "/leitura");
  const box = await railButton(a, "Bloqueador de anúncios", false);
  assert(box.width >= 20);
  await a.getByLabel("Rascunho").fill("Exemplo");
  const { tab: b, id: active } = await makeTab(
    secret,
    "https://www.youtube.com/watch?v=orlaLocal01",
  );
  assert.deepEqual(await b.evaluate(() => window.responseAtStart), player);
  const found = await b.evaluate(
    async () => await (await fetch("/youtubei/v1/player")).json(),
  );
  assert.deepEqual(found, player);
  assert((await railButton(b, "Orla Player", false)).width > 10);
  console.log("Barra, player e resposta inicial e dinâmica do YouTube OK");
  const split = await secret.evaluate(
    ({ windowId, active, target }) =>
      chrome.runtime.sendMessage({
        cmd: "orla-split",
        windowId,
        action: { kind: "start", active, target },
      }),
    { windowId: privateId, active, target },
  );
  assert(split?.ok, JSON.stringify(split));
  const pair = await until(secret, async () => {
    const t = (await chrome.tabs.query({})).filter((t) => t.splitViewId >= 0);
    return (
      t.length === 2 &&
      t.every((x) => x.incognito) &&
      t[0].splitViewId === t[1].splitViewId &&
      t.map((t) => t.id)
    );
  });
  assert.deepEqual(pair, [active, target]);
  assert((await secret.evaluate(keys)).includes("orla-split:" + privateId));
  const inspect = () =>
    page.evaluate(
      async (s) => ({
        session: JSON.stringify(await chrome.storage.session.get()),
        local: JSON.stringify(await chrome.storage.local.get()),
        privateTabs: (await chrome.tabs.query({})).some((x) => x.incognito),
        history: (await chrome.history.search({ text: s })).length,
      }),
      suffix,
    );
  const normal = await inspect();
  assert(!normal.session.includes("orla-split:" + privateId));
  assert(
    !normal.local.includes(suffix) &&
      !normal.session.includes(suffix) &&
      normal.history === 0 &&
      !normal.privateTabs,
  );
  assert.equal(await a.getByLabel("Rascunho").inputValue(), "Exemplo");
  await b.close();
  await a.close();
  await secret.close();
  await wait(1800);
  const again = await privateWindow(ctx, page);
  await until(
    again,
    async (site) =>
      (await chrome.contentSettings.camera.get({ primaryUrl: site }))
        .setting === "ask",
    site,
    { timeout: 6000 },
  );
  assert(!(await again.evaluate(keys)).includes("temporaryRules"));
  assert.equal(await again.evaluate(getRule, site), before);
  assert.equal((await inspect()).history, 0);
  console.log(
    "Divisão, formulário, histórico e fim da sessão OK",
    both ? "com uBO completo" : "com filtros de reserva",
  );
} finally {
  await close();
}
