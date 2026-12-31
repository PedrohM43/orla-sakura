// A synthetic silent movie served entirely locally under a YouTube origin.
// Assert the document ID and form state as well as visible moving pixels.
import assert from "node:assert/strict";
import { browser, origin } from "./browser.mjs";
import { privateBrowser, privateWindow } from "./private-browser.mjs";
import { until } from "./until.mjs";
import { newClip, movingPicture, send } from "./movie-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
const off = process.argv.includes("--private");
const opts = { args: ["--host-resolver-rules=MAP * ~NOTFOUND"] };
const { ctx, page, close } = await (off ? privateBrowser(opts) : browser(opts));
const movie = "https://www.youtube.com/watch?v=abcdefghijk";
try {
  await page.waitForURL(origin + "index.html");
  const home = off ? await privateWindow(ctx, page, false) : page;
  let loaded = 0;
  await ctx.route(/^https?:/, (route) => {
    if (route.request().url() === movie) {
      loaded++;
      return route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><meta charset=utf-8><title>Serra ao entardecer - YouTube</title><style>section{position:relative;width:640px;height:360px}#layer{position:absolute;inset:0}video{display:block;width:100%}</style><section><video muted playsinline loop></video><div id="layer"></div></section><input>',
      });
    }
    return route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><meta charset=utf-8><style>body{margin:0}header{position:fixed;left:0;top:0;width:100vw;height:40px}main{padding-top:45px}</style><header>Teste</header><main>Leitura</main>",
    });
  });
  const readTab = async () => {
    const ready = ctx.waitForEvent("page");
    await home.evaluate(async () => {
      await chrome.tabs.create({
        windowId: (await chrome.windows.getCurrent()).id,
        url: "https://leitura.orla.test/",
      });
    });
    const p = await ready;
    await railButton(p, "Orla Player", false);
    return p;
  };
  await home.evaluate(() => {
    window.playerWindows = 0;
    window.playerDetaches = 0;
    chrome.windows.onCreated.addListener(() => window.playerWindows++);
    chrome.tabs.onDetached.addListener(() => window.playerDetaches++);
  });
  const inspect = () =>
    home.evaluate(async () => {
      const { id } = await chrome.windows.getCurrent();
      const t = (await chrome.tabs.query({})).find((t) =>
        t.url?.includes("youtube.com/watch"),
      );
      if (!t) return {};
      const w = await chrome.windows.get(t.windowId);
      const frame = await chrome.webNavigation.getFrame({
        tabId: t.id,
        frameId: 0,
      });
      return {
        id: t.id,
        owner: id,
        win: t.windowId,
        doc: frame?.documentId,
        state: w.state,
        newWindows: window.playerWindows,
        detached: window.playerDetaches,
        group: t.groupId >= 0 ? await chrome.tabGroups.get(t.groupId) : null,
        active: t.active,
        private: t.incognito,
        index: t.index,
        discardable: t.autoDiscardable,
      };
    });
  const first = await readTab(),
    reader = await readTab();
  const clip = await newClip(ctx, movie, off ? await readTab() : undefined);
  await clip.locator("input").fill("rascunho local");
  const before = await inspect();
  await send(clip);
  await until(reader, () => !document.hidden);
  await railButton(reader, "Devolver aba ao navegador", false);
  const docked = await inspect();
  assert.notEqual(docked.state, "minimized");
  assert.equal(docked.newWindows, 0);
  assert.equal(docked.detached, 0);
  assert.equal(docked.active, false);
  assert.equal(docked.group?.collapsed, true);
  assert.equal(docked.group?.title, "▶");
  assert.equal(docked.discardable, false);
  assert.equal(docked.private, off);
  assert.equal(docked.doc, before.doc);
  assert.equal(docked.id, before.id);
  assert.equal(docked.win, before.owner);
  await movingPicture(reader);
  await first.bringToFront();
  await movingPicture(first);
  await home.bringToFront();
  await movingPicture(home);
  await reader.bringToFront();
  await movingPicture(reader);
  await reader.setViewportSize({ width: 720, height: 820 });
  const small = await movingPicture(reader);
  await until(
    reader,
    (y) => document.querySelector("header").getBoundingClientRect().top >= y,
    small.y + small.h - 1,
  );
  assert.ok(small.w > 620);
  // A fixed-width reader must keep its content visible on subsequent scans.
  await reader.setViewportSize({ width: 1250, height: 850 });
  await reader.evaluate(() => {
    const card = document.createElement("section");
    card.style.cssText = "min-width:920px;height:220px";
    document.body.appendChild(card);
  });
  await until(
    reader,
    () => {
      const r = document.querySelector("section").getBoundingClientRect();
      return r.width >= 919 && r.right <= innerWidth + 1 && r.left > 240;
    },
    null,
    { timeout: 5000 },
  );
  for (let i = 0; i < 2; i++) {
    await reader.evaluate(() => document.dispatchEvent(new Event("scrollend")));
    await reader.waitForTimeout(350);
    assert.ok((await reader.locator("section").boundingBox()).width >= 919);
  }
  await reader.evaluate(() => document.querySelector("section").remove());
  await reader.setViewportSize({ width: 1440, height: 900 });
  // Opening the music panel parks the movie without closing the source.
  await railButton(reader, "Orla Music");
  await railButton(reader, "Voltar ao vídeo", false);
  await until(clip, () => document.querySelector("video").paused, undefined, {
    timeout: 5000,
  });
  assert.equal((await inspect()).doc, before.doc);
  await railButton(reader, "Voltar ao vídeo");
  await railButton(reader, "Devolver aba ao navegador", false);
  await railButton(reader, "Reproduzir");
  await movingPicture(reader);
  assert.equal((await inspect()).doc, before.doc);
  await railButton(reader, "Flutuar");
  await railButton(reader, "Encaixar", false);
  await movingPicture(reader);
  await railButton(reader, "Encaixar");
  await railButton(reader, "Devolver aba ao navegador");
  await until(
    home,
    async () =>
      !!(await chrome.tabs.query({ currentWindow: true, active: true })).find(
        (t) => t.url?.includes("youtube.com/watch"),
      ),
    undefined,
    { timeout: 4000 },
  );
  await until(clip, () => !document.hidden);
  const back = await inspect();
  assert.equal(back.group, null);
  assert.equal(back.newWindows, 0);
  assert.equal(back.detached, 0);
  assert.equal(back.doc, before.doc);
  assert.equal(back.index, before.index);
  assert.equal(back.win, before.owner);
  assert.equal(back.discardable, before.discardable);
  assert.equal(await clip.locator("input").inputValue(), "rascunho local");
  assert.equal(loaded, 1);
  await send(clip);
  await railButton(reader, "Devolver aba ao navegador", false);
  await movingPicture(reader);
  const button = await railButton(reader, "Fechar e pausar", false);
  await reader.mouse.move(
    button.x + button.width / 2,
    button.y + button.height / 2,
  );
  await reader.waitForTimeout(160);
  await railButton(reader, "Fechar e pausar");
  await until(clip, () => document.querySelector("video").paused, undefined, {
    timeout: 5000,
  });
  await until(
    home,
    async () =>
      !!(await chrome.tabs.query({ currentWindow: true })).find((t) =>
        t.url?.includes("youtube.com/watch"),
      ),
  );
  assert.equal((await inspect()).doc, before.doc);
  assert.equal(loaded, 1);
  // Closing the owning browser while the movie is still docked must not
  // leave an orphan background window, especially in private mode.
  const created = ctx.waitForEvent("page");
  await home.evaluate(async (url) => {
    await chrome.windows.create({
      url,
      incognito: chrome.extension.inIncognitoContext,
    });
  }, origin + "index.html");
  const control = await created;
  await control.waitForURL(origin + "index.html");
  await clip.bringToFront();
  await clip.evaluate(() => document.querySelector("video").play());
  await send(clip);
  await railButton(reader, "Devolver aba ao navegador", false);
  const finalSeat = await inspect();
  assert.equal(finalSeat.win, before.owner);
  assert.equal(finalSeat.newWindows, 1); // Only the control window created above.
  assert.equal(finalSeat.detached, 0);
  assert.equal(finalSeat.group?.collapsed, true);
  assert.equal(finalSeat.doc, before.doc);
  await control.evaluate(async (id) => {
    await chrome.windows.remove(id);
  }, before.owner);
  await until(
    control,
    async (id) => !(await chrome.windows.getAll()).some((w) => w.id === id),
    finalSeat.win,
    { timeout: 6500 },
  );
  assert.equal(loaded, 1);
  // With just the source tab left, the welcome surface belongs to the
  // same window. No blank popup or transient detach may be necessary.
  const alone = await control.evaluate(async () => ({
    owner: (await chrome.windows.getCurrent()).id,
    count: (await chrome.tabs.query({ currentWindow: true })).length,
    windows: (await chrome.windows.getAll()).length,
  }));
  assert.equal(alone.count, 1);
  const lastClip = await newClip(ctx, movie, control);
  const initialLoad = await lastClip.evaluate(() => performance.timeOrigin);
  const incoming = ctx.waitForEvent("page");
  await send(lastClip);
  const landing = await incoming;
  await landing.waitForURL(origin + "index.html");
  await railButton(landing, "Devolver aba ao navegador", false);
  await movingPicture(landing);
  const now = await landing.evaluate(async () => ({
    owner: (await chrome.windows.getCurrent()).id,
    count: (await chrome.tabs.query({ currentWindow: true })).length,
    windows: (await chrome.windows.getAll()).length,
    active: !document.hidden,
  }));
  assert.deepEqual(now, { ...alone, count: 2, active: true });
  await railButton(landing, "Devolver aba ao navegador");
  await until(lastClip, () => !document.hidden);
  assert.equal(
    await lastClip.evaluate(() => performance.timeOrigin),
    initialLoad,
  );
  assert.equal(loaded, 2);
  console.log(
    "OK YouTube local · uma janela, aba única e múltiplas, mesmo documento, rascunho, três trocas, janela estreita, largura mínima, flutuar, devolver, pausar e encerrar · " +
      (off ? "privado" : "comum"),
  );
} finally {
  await (close ? close() : ctx.close());
}
