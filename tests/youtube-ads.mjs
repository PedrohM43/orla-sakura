// All responses are local fixtures in a disposable Chromium context.
// No request reaches YouTube. Exercise the actual extension at document_start.
import assert from "node:assert/strict";
import { browser, origin } from "./browser.mjs";
import { until } from "./until.mjs";
import { railButton, clickInPanel } from "./pane-controls.mjs";
import path from "node:path";
import fs from "node:fs";
import { setTimeout as delay } from "node:timers/promises";

const desktop = "www.youtube.com";
const mobile = "m.youtube.com";
const bare = "youtube.com";
const all = [desktop, mobile, bare];
const content = {
  videoDetails: { videoId: "orlaLocal01", title: "Aula de matemática" },
  playabilityStatus: { status: "OK" },
  streamingData: { adaptiveFormats: [{ itag: 140 }, { itag: 137 }] },
  captions: { language: "pt" },
  adBreakHeartbeatParams: "untouched",
};
const paid = {
  ...content,
  adPlacements: [{ at: 0 }],
  adSlots: [{ slot: 1 }],
  playerAds: [{ placement: "before" }],
};
const next = {
  watchNextResponse: { heading: "A seguir", adSlots: ["unrelated"] },
};
const batch = (data) => [{ playerResponse: data }, next];
const { ctx, page: home } = await browser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const url = (host, route = "/watch?v=orlaLocal01") => "https://" + host + route;
const requests = [];
const errors = [];
try {
  await home.waitForURL(origin + "index.html");
  await until(
    home,
    async () => !!(await chrome.storage.session.get("started")).started,
  );
  await ctx.route(/^https:\/\//, (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith("/youtubei/")) {
      requests.push(u.pathname);
      return route.fulfill({
        status: u.searchParams.has("error") ? 403 : 200,
        contentType: u.searchParams.has("plain")
          ? "text/plain"
          : "application/json; charset=UTF-8",
        headers: { "Access-Control-Allow-Origin": "*", "X-Sample": "original" },
        body: u.searchParams.has("broken")
          ? "{bad"
          : JSON.stringify(
              u.pathname.endsWith("/get_watch") ? batch(paid) : paid,
            ),
      });
    }
    const data = u.searchParams.has("login")
      ? { ...paid, playabilityStatus: { status: "LOGIN_REQUIRED" } }
      : paid;
    return route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: {
        "Content-Security-Policy":
          "default-src 'none'; script-src 'nonce-b3JsYQ=='; frame-src https://www.youtube.com; connect-src https:; style-src 'self'",
      },
      body:
        '<!doctype html><meta charset="utf-8"><title>Aula de matemática</title><script nonce="b3JsYQ==">var ytInitialPlayerResponse = ' +
        JSON.stringify(data) +
        ";window.atStart=structuredClone(ytInitialPlayerResponse);</script><main><h1>Aula de matemática</h1><p>Primeira parte</p></main>" +
        (u.searchParams.has("frame")
          ? '<iframe src="https://www.youtube.com/watch?v=orlaLocal01"></iframe>'
          : ""),
    });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(9500);
  page.on("pageerror", (e) => errors.push(e.message));
  const registered = async (hosts) =>
    until(
      home,
      async (hosts) => {
        const scripts = (
          await chrome.scripting.getRegisteredContentScripts()
        ).filter((s) => s.js.includes("youtube-player.js"));
        return (
          scripts.length === hosts.length &&
          hosts.every((h) =>
            scripts.some(
              (s) =>
                s.matches.length === 1 &&
                s.matches[0] === "https://" + h + "/*" &&
                s.runAt === "document_start" &&
                s.world === "MAIN" &&
                !s.allFrames &&
                s.persistAcrossSessions,
            ),
          )
        );
      },
      hosts,
      { timeout: 10000 },
    );
  const set = async (patch) =>
    home.evaluate(async (patch) => {
      const { prefs } = await chrome.storage.local.get("prefs");
      await chrome.storage.local.set({ prefs: { ...prefs, ...patch } });
    }, patch);
  const atStart = (p = page) => p.evaluate(() => window.atStart);
  const visit = async (host, expected, route) => {
    await page.goto(url(host, route));
    assert.deepEqual(await atStart(), expected, host + " " + route);
  };
  await registered(all);
  for (const host of all) await visit(host, content);
  await visit("www.youtube.com.orla.test", paid);
  await visit("music.youtube.com", paid);
  await visit("www.youtube.com:8443", paid);
  await visit(desktop, paid, "/embed/orlaLocal01");
  await visit(
    desktop,
    { ...paid, playabilityStatus: { status: "LOGIN_REQUIRED" } },
    "/watch?login",
  );
  await visit(desktop, content, "/watch?frame");
  const child = page
    .frames()
    .find((f) => f !== page.mainFrame() && f.url() === url(desktop));
  assert(child);
  assert.deepEqual(await atStart(child), paid);
  await visit(desktop, content, "/results");
  const reading = await page.evaluate(async () => {
    history.pushState(null, "", "/watch?v=orlaLocal01");
    const endpoint = "/youtubei/v1/player";
    const response = await fetch(
      new Request(endpoint + "?key=sample", { method: "POST", body: "{}" }),
    );
    const first = response.clone();
    const before = response.bodyUsed;
    const data = await response.json();
    const used = response.bodyUsed;
    const again = await response.text().then(
      () => false,
      () => true,
    );
    const raw = await first.text();
    const batch = await fetch(new URL("/youtubei/v1/get_watch", location.href));
    const copy = batch.clone();
    const another = batch.clone();
    const reader = batch.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return {
      data,
      before,
      used,
      again,
      raw: JSON.parse(raw),
      same: response.url === location.origin + endpoint + "?key=sample",
      header: response.headers.get("X-Sample"),
      stream: JSON.parse(text),
      other: await copy.json(),
      copyText: JSON.parse(await another.text()),
      endpoint: await (await fetch(endpoint + "_other")).json(),
      broken: await (await fetch(endpoint + "?broken")).text(),
      plain: await (await fetch(endpoint + "?plain")).json(),
      error: await (await fetch(endpoint + "?error")).json(),
      foreign: await (await fetch("https://m.youtube.com" + endpoint)).json(),
    };
  });
  assert.deepEqual(reading, {
    data: content,
    before: false,
    used: true,
    again: true,
    raw: content,
    same: true,
    header: "original",
    stream: batch(content),
    other: batch(content),
    copyText: batch(content),
    endpoint: paid,
    broken: "{bad",
    plain: paid,
    error: paid,
    foreign: paid,
  });
  assert.equal(requests.length, 7);

  const label = "Filtrar anúncios no player do YouTube";
  const shield = async () => {
    // The toolbar lives in a closed shadow tree, so look up the frame
    // directly, just like the other shield integration checks.
    for (let i = 0; i < 100; i++) {
      const surface = page
        .frames()
        .find((f) => f.url().startsWith(origin + "surface.html"));
      if (
        surface &&
        (await surface
          .getByRole("switch", { name: label })
          .isVisible()
          .catch(() => false))
      )
        return surface;
      if (!surface && i === 8) await railButton(page, "Bloqueador de anúncios");
      await delay(80);
    }
    throw Error("O controle do YouTube não apareceu no escudo.");
  };
  const reload = async (frame) => {
    const loaded = page.waitForEvent("load");
    await clickInPanel(
      frame.getByRole("button", { name: "Recarregar página" }),
    );
    await loaded;
  };
  for (const on of [false, true]) {
    const frame = await shield();
    const toggle = frame.getByRole("switch", { name: label });
    assert.equal(await toggle.getAttribute("aria-checked"), String(!on));
    if (!on && process.env.ORLA_SHIELD_SHOTS) {
      fs.mkdirSync(process.env.ORLA_SHIELD_SHOTS, { recursive: true });
      await page.mouse.move(800, 300);
      await frame.evaluate(() => document.fonts.ready);
      await frame
        .locator(".orla-shield")
        .screenshot({
          path: path.join(process.env.ORLA_SHIELD_SHOTS, "escudo-youtube.png"),
          animations: "disabled",
        });
    }
    await clickInPanel(toggle);
    await registered(on ? all : []);
    assert(
      (
        await home.evaluate(() =>
          chrome.declarativeNetRequest.getEnabledRulesets(),
        )
      ).includes("ads"),
    );
    await reload(frame);
    assert.deepEqual(await atStart(), on ? content : paid);
  }
  for (const paused of [true, false]) {
    const frame = await shield();
    await clickInPanel(
      frame.getByRole("switch", { name: "Bloquear anúncios em " + desktop }),
    );
    await registered(paused ? [bare, mobile] : all);
    await reload(frame);
    assert.deepEqual(await atStart(), paused ? paid : content);
  }
  await set({ trusted: [bare] });
  await registered([]);
  await visit(mobile, paid);
  await set({ trusted: [], adBlock: false });
  await registered([]);
  await visit(desktop, paid);
  await set({ adBlock: true, hideAds: false });
  await registered(all);
  await visit(desktop, content);
  await set({ trusted: [mobile] });
  await registered([bare, desktop]);
  await visit(mobile, paid);
  await visit(desktop, content);
  assert.deepEqual(errors, []);
  console.log(
    "YouTube OK",
    JSON.stringify({
      hosts: all.length,
      requests: requests.length,
      firstScript: true,
      player: true,
      getWatch: true,
      exceptions: true,
      shieldToggle: true,
      errors,
    }),
  );
} finally {
  await ctx.close();
}
