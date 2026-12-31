// Real tab audio, generated video and a simulated panel. All pages are local.
import assert from "node:assert/strict";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { movingPicture, send, newClip } from "./movie-fixture.mjs";
import { until } from "./until.mjs";

const { ctx, home, close, snapshot } = await localPanel();
const movie = "https://video.orla.test/";
const watch = "https://www.youtube.com/watch?v=orla-focus";
const setPrefs = (overrides) =>
  home.evaluate(async (values) => {
    const { prefs } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({ prefs: { ...prefs, ...values } });
  }, overrides);
const audio = (page, player) =>
  until(
    home,
    async ([a, b, watch, movie]) => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const check = (url, value) =>
        tabs.find((t) => t.url === url)?.mutedInfo?.muted === value;
      return check(watch, a) && check(movie, b);
    },
    [page, player, watch, movie],
    { timeout: 6000 },
  );
const metadata = () =>
  home.evaluate(async () => {
    const id = (await chrome.windows.getCurrent()).id;
    const key = "player:" + id;
    const item = (await chrome.storage.session.get(key))[key];
    return {
      player: item?.id,
      width: (await chrome.storage.local.get("prefs")).prefs.panelWidth,
    };
  });
try {
  await ctx.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url !== movie && url !== watch && url !== watch + "&extra")
      return route.abort();
    return route.fulfill({
      contentType: "text/html",
      headers: {
        "Content-Security-Policy":
          "default-src 'none';media-src blob:;style-src 'unsafe-inline';frame-ancestors 'none'",
      },
      body:
        '<!doctype html><meta charset="utf-8"><title>Teste local</title>' +
        (url === movie
          ? '<style>body{margin:0}section{position:relative;width:640px;height:360px}#layer{position:absolute;inset:0}video{display:block;width:100%}</style><section><video muted playsinline loop></video><div id="layer"></div></section>'
          : "<style>body{margin:0;background:#17151d;color:white;font:18px Segoe UI}header{position:fixed;top:0;left:0;right:0;height:62px;background:#262334;padding:0 24px;line-height:62px}main{padding:90px 24px}textarea{display:block;margin-top:12px;width:80%;padding:18px;background:#292432;color:white;border:1px solid #514360;border-radius:12px;font:16px Segoe UI}</style><header>Página de demonstração</header><main>Minhas anotações<textarea></textarea></main>"),
    });
  });
  // Exercise the actual switches in the new tab, including persistence.
  const settings = () => railButton(home, "Configurações da barra");
  await settings();
  const slimSwitch = home.getByRole("switch", { name: /^Barra lateral fina/ });
  const smartSwitch = home.getByRole("switch", { name: /^Foco Inteligente/ });
  await slimSwitch.waitFor({ timeout: 8000 });
  assert.equal(await slimSwitch.getAttribute("aria-checked"), "false");
  assert.equal(await smartSwitch.getAttribute("aria-checked"), "true");
  await slimSwitch.click();
  await until(
    home,
    () =>
      document.querySelector(".app-rail")?.getBoundingClientRect().width === 34,
  );
  await settings();
  await until(
    home,
    () =>
      document.querySelector(".home-canvas")?.getBoundingClientRect().left ===
      34,
  );
  await home.reload();
  await until(
    home,
    () =>
      document.querySelector(".home-canvas")?.getBoundingClientRect().left ===
      34,
  );
  await settings();
  await slimSwitch.click();
  await until(
    home,
    () =>
      document.querySelector(".app-rail")?.getBoundingClientRect().width === 46,
  );
  await settings();
  await until(
    home,
    () =>
      document.querySelector(".home-canvas")?.getBoundingClientRect().left ===
      46,
  );
  const p = await ctx.newPage();
  const size = (width) => p.setViewportSize({ width, height: 930 });
  const click = (name) => railButton(p, name);
  const edge = (l, r = 0) =>
    until(
      p,
      ([a, b]) => {
        const h = document.querySelector("header").getBoundingClientRect();
        return (
          Math.abs(h.left - a) < 1 &&
          Math.abs(h.right - document.documentElement.clientWidth + b) < 1
        );
      },
      [l, r],
      { timeout: 7000 },
    );
  const note = p.locator("textarea");
  await size(1670);
  await p.goto(watch);
  await edge(46);
  await note.fill("Escrevendo sem perder o rascunho");
  await setPrefs({
    slimRail: true,
    panelWidth: 570,
    panelPinned: true,
    railSide: "left",
    openSide: "right",
  });
  await edge(34);
  const slim = await railButton(p, "WhatsApp", false);
  assert.ok(slim.x >= 0 && slim.x + slim.width <= 34 && slim.width >= 24);
  const clip = await newClip(ctx, movie);
  await until(
    clip,
    () =>
      document.querySelector("video").getVideoPlaybackQuality()
        .totalVideoFrames > 2,
  );
  const before = await snapshot();
  await send(clip);
  await until(
    p,
    () =>
      !document.hidden &&
      document.querySelector("header").getBoundingClientRect().left > 270,
  );
  await movingPicture(p);
  await click("WhatsApp");
  await edge(604);
  const frame =
    p.frames().find((f) => f.url().includes("surface.html")) ||
    (await p.waitForEvent("framenavigated", {
      predicate: (f) => f.url().includes("surface.html"),
    }));
  const panel = await frame.frameElement();
  const original = await metadata();
  assert.ok(original.player);
  const initial = await movingPicture(p);
  const top = await panel.boundingBox();
  assert.equal(top.width, 570);
  assert.ok(top.y >= initial.y + initial.h);
  console.log("Barra de 34 px, vídeo em movimento e painel fixado.");
  await click("Focar YouTube");
  await edge(318);
  const small = await movingPicture(p);
  assert.ok(small.w < initial.w && small.y > 0);
  await audio(false, false);
  await click("Som acompanha o foco");
  await audio(false, true);
  await click("Focar Player");
  await edge(999);
  await audio(true, false);
  const big = await movingPicture(p);
  assert.ok(big.w > initial.w && big.h > initial.h);
  await click("Focar WhatsApp");
  await edge(852);
  const mini = await movingPicture(p);
  assert.ok(mini.h < initial.h && mini.h >= 90);
  const full = await panel.boundingBox();
  assert.ok(full.height > top.height && full.y >= mini.y + mini.h);
  await audio(true, false);
  await note.focus();
  await p.keyboard.press("Escape");
  await edge(604);
  await audio(false, false);
  assert.deepEqual(await panel.boundingBox(), top);
  assert.deepEqual(await metadata(), original);
  assert.equal(await note.inputValue(), "Escrevendo sem perder o rascunho");
  assert.deepEqual(await snapshot(), before);
  console.log("Quatro modos, Esc, áudio e rascunho preservados.");
  const mix = async (name) => {
    await click("Escolher o som das abas");
    await click(name);
  };
  await mix("Ouvir só Player");
  await audio(true, false);
  await click("Focar YouTube");
  await edge(318);
  await audio(false, true);
  await click("Juntos");
  await edge(604);
  await audio(true, false);
  await mix("Silenciar os dois vídeos");
  await audio(true, true);
  await click("Focar Player");
  await edge(999);
  await audio(true, true);
  const extra = await ctx.newPage();
  await extra.goto(watch + "&extra");
  await audio(false, false);
  assert.equal(
    await home.evaluate(
      async () =>
        (await chrome.tabs.query({ currentWindow: true, active: true }))[0]
          .mutedInfo.muted,
    ),
    false,
  );
  await extra.close();
  await p.bringToFront();
  await audio(true, true);
  await click("Juntos");
  await edge(604);
  await mix("Restaurar som original");
  await audio(false, false);
  console.log(
    "Som manual em Juntos, silêncio nos dois vídeos e terceira aba sem alterações.",
  );
  // An existing mute was not made by Focus and belongs to the user.
  await home.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({ currentWindow: true })).find(
      (t) => t.url === url,
    );
    await chrome.tabs.update(tab.id, { muted: true });
  }, movie);
  await click("Focar YouTube");
  await edge(318);
  await click("Juntos");
  await edge(604);
  await audio(false, true);
  await click("Focar Player");
  await edge(999);
  await audio(true, true);
  await setPrefs({ smartFocus: false });
  await edge(604);
  await audio(false, true);
  await setPrefs({ smartFocus: true, slimRail: false });
  await edge(616);
  await click("Mover barra para a direita");
  await edge(0, 616);
  await setPrefs({ slimRail: true });
  await edge(0, 604);
  await click("Focar WhatsApp");
  await edge(0, 852);
  await click("Focar WhatsApp");
  await edge(0, 604);
  assert.ok((await movingPicture(p)).w > 550);
  assert.deepEqual(await snapshot(), before);
  assert.deepEqual(await metadata(), original);
  console.log("Desativação, som preexistente e barra fina dos dois lados.");
  // Temporarily reserve space even if the user normally overlays apps.
  await setPrefs({ panelPinned: false });
  await edge(0, 34);
  await click("Focar YouTube");
  await edge(0, 318);
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Enter");
  await edge(0, 999);
  await p.keyboard.press("Escape");
  await edge(0, 34);
  assert.equal(
    await home.evaluate(
      async () => (await chrome.storage.local.get("prefs")).prefs.panelPinned,
    ),
    false,
  );
  assert.deepEqual(await metadata(), original);
  console.log("Teclado, preferências e restauração da sobreposição.");
} finally {
  await close();
}
