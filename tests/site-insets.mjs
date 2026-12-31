// Reproduce viewport-based sites offline, including the watch page's
// absolute app root, fixed masthead, two columns and late client mounts.
import assert from "node:assert/strict";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const { ctx, home, close } = await localPanel();
const watch = "https://www.youtube.com/watch?v=orla-layout";
const fixture = `<!doctype html><meta charset="utf-8"><title>Vídeo local</title>
<style>
  body{margin:0;overflow:auto}
  ytd-app{position:absolute;left:0;right:0;top:0;min-height:210vh}
  header{position:fixed;top:0;left:0;right:0;height:56px;background:#080912}
  ytd-watch-flexy{display:block;margin-top:56px}
  #columns{min-width:1008px;display:flex;justify-content:center}
  #primary{margin-left:16px;padding-right:16px;flex:1 1 0;min-width:640px}
  #secondary{min-width:320px;height:140px}
  #player-container-outer{min-width:640px;position:relative;aspect-ratio:16/9;background:#313152}
  #player{position:absolute;inset:0}
  #title{font:600 21px sans-serif}
  #bottom-row{display:flex}
  #description{min-width:381px;flex:1}
  #closed{position:fixed;left:0;top:100px;transform:translateX(-100%);width:200px;height:240px}
  /* A wide live player gets a 480px minimum height even when the dock
     takes up part of a desktop viewport. The centered row can extend
     under either edge without increasing the document's scrollWidth. */
  .live{
    --ytd-watch-flexy-min-player-width:calc(480px * (16 / 9));
    --ytd-watch-flexy-sidebar-min-width:320px;
    --ytd-watch-flexy-horizontal-page-margin:16px;
    display:flex;flex-direction:column;align-items:center
  }
  .live #columns{width:100%;min-width:calc(var(--ytd-watch-flexy-min-player-width) + 368px)}
  .live :is(#primary,#player-container-outer){min-width:var(--ytd-watch-flexy-min-player-width)}
  .live #secondary{width:528px;padding-right:16px;min-width:320px}
  .live #chat-container{height:120px;background:#292238}
  #owner{height:42px}
  @media(max-width:1000px){#secondary{display:none}#columns{min-width:0}#primary,#player-container-outer{min-width:320px}}
</style>
<ytd-app><header></header><ytd-watch-flexy><div id="columns">
<div id="primary"><div id="player-container-outer"><div id="player"></div></div>
<div id="above-the-fold"><h1 id="title">Um dia na serra</h1>
<div id="top-row"><div id="owner">Canal local</div></div>
<div id="bottom-row"><div id="description">Descrição do vídeo</div></div></div></div>
<div id="secondary"><div id="chat-container">Chat ao vivo</div>Para ver depois</div></div></ytd-watch-flexy></ytd-app>
<div id="closed"></div>`;

const inspect = ([l, r]) => {
  const width = document.documentElement.clientWidth;
  const rect = (s) => document.querySelector(s).getBoundingClientRect();
  const app = rect("ytd-app");
  const player = rect("#player");
  const outside = [
    "header",
    "#columns",
    "#primary",
    "#player",
    "#title",
    "#owner",
    "#chat-container",
    "#description",
    "#secondary",
  ].filter((s) => {
    const box = rect(s);
    return box.width && (box.left < l - 1 || box.right > width - r + 1);
  });
  return (
    !outside.length &&
    Math.abs(app.left - l) < 1 &&
    Math.abs(app.right - width + r) < 1 &&
    Math.abs(player.left - app.left - 16) < 1 &&
    player.width > 0 &&
    rect("#closed").right <= 0 &&
    document.documentElement.scrollWidth <= width + 1
  );
};
try {
  await ctx.route(/^https?:/, (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'",
      },
      body:
        route.request().url() === watch
          ? fixture
          : '<!doctype html><style>body{margin:0}</style><main style="width:100vw;min-height:100vh">Leitura</main>',
    }),
  );
  const p = await ctx.newPage();
  await p.goto(watch);
  const check = async (l, r) => until(p, inspect, [l, r], { timeout: 5000 });
  const size = async (width) => p.setViewportSize({ width, height: 865 });
  const click = (name) => railButton(p, name);
  await check(46, 0);
  await p.evaluate(() => scrollTo(0, 500));
  await p.waitForTimeout(400);
  await check(46, 0);
  await p.evaluate(() => scrollTo(0, 0));
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    const root = document.querySelector("ytd-app");
    const clone = root.cloneNode(true);
    root.remove();
    document.body.prepend(clone);
  });
  await check(46, 0);
  for (const width of [320, 390, 760, 1024, 1366, 1920]) {
    await size(width);
    await check(46, 0);
  }
  await click("Mover barra para a direita");
  for (const width of [1366, 1024, 720, 390, 320, 1100]) {
    await size(width);
    await check(0, 46);
  }
  await click("Meu espaço");
  await check(0, 396);
  assert.ok(
    await p.evaluate(
      () =>
        document.querySelector("#secondary").getBoundingClientRect().top >=
        document.querySelector("#title").getBoundingClientRect().bottom,
    ),
  );
  await click("Mover barra para a esquerda");
  await check(396, 0);
  await click("Meu espaço");
  await check(46, 0);
  await click("Ocultar barra do Orla");
  await check(0, 0);
  assert.equal(
    await p.evaluate(() =>
      [...document.querySelectorAll("*")].some((el) =>
        el
          .getAttributeNames()
          .some((name) => name.startsWith("data-orla-inset-")),
      ),
    ),
    false,
  );
  await click("Mostrar barra do Orla");
  await check(46, 0);
  await p.keyboard.press("Escape");
  await p.locator("#player").evaluate((el) => el.requestFullscreen());
  await until(
    p,
    () =>
      document.fullscreenElement &&
      document.documentElement.getBoundingClientRect().left === 0,
  );
  await p.evaluate(() => document.exitFullscreen());
  await check(46, 0);
  await p.goto("https://texto.orla.test/");
  const fits = ([l, r]) => {
    const box = document.querySelector("main").getBoundingClientRect();
    return (
      Math.abs(box.left - l) < 1 &&
      Math.abs(box.right - document.documentElement.clientWidth + r) < 1
    );
  };
  await until(p, fits, [46, 0]);
  await click("Mover barra para a direita");
  await until(p, fits, [0, 46]);
  await p.goBack();
  await check(0, 46);
  await size(1903);
  await click("Mover barra para a esquerda");
  await check(46, 0);
  await home.evaluate(async () => {
    const { prefs } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({
      prefs: {
        ...prefs,
        panelPinned: true,
        panelWidth: 727,
        railSide: "left",
        openSide: "left",
      },
    });
  });
  await click("WhatsApp");
  await until(
    p,
    () =>
      Math.abs(
        document.querySelector("header").getBoundingClientRect().left - 773,
      ) < 1,
  );
  await p.evaluate(() =>
    document.querySelector("ytd-watch-flexy").classList.add("live"),
  );
  await check(773, 0);
  assert.ok((await railButton(p, "WhatsApp", false)).x >= 726);
  // Keep both columns usable. Hiding the chat or clipping its parent
  // should not pass merely because the page no longer scrolls horizontally.
  const live = await p.evaluate(() => {
    const rect = (s) => document.querySelector(s).getBoundingClientRect();
    const chat = rect("#chat-container");
    const video = rect("#player");
    return {
      edge: rect("header").left,
      video: video.left,
      title: rect("#title").left,
      channel: rect("#owner").left,
      chat: chat.width,
      alongside: chat.left >= video.right && chat.top < video.bottom,
    };
  });
  assert.equal(live.title, live.edge + 16);
  assert.equal(live.video, live.title);
  assert.equal(live.channel, live.title);
  assert.ok(live.alongside && live.chat >= 320);
  console.log("Live com painel fixado", live);
  for (const side of ["left", "right"]) {
    if (side === "right") await click("Mover barra para a direita");
    for (const width of [
      1920, 1903, 1792, 1784, 1776, 1536, 1366, 1268, 1100, 1920,
    ]) {
      await size(width);
      await check(side === "left" ? 773 : 0, side === "right" ? 773 : 0);
    }
    await p.evaluate(() => scrollTo(10000, 240));
    await p.waitForTimeout(320);
    await check(side === "left" ? 773 : 0, side === "right" ? 773 : 0);
    assert.equal(await p.evaluate(() => scrollX), 0);
  }
  await click("WhatsApp");
  await check(0, 46);
  // The logotype on desktop searches can hang to the left of its form,
  // even after a fixed header and the search results themselves reflow.
  await ctx.route("https://www.google.com/search*", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!doctype html><style>html,body{min-width:1400px;margin:0}
    #searchform{position:fixed;top:0;left:0;width:100vw;min-width:1400px;height:114px}
    form{position:relative;margin-left:64px;max-width:850px;top:22px}
    #logo{position:absolute;left:-128px;width:95px;height:36px}
    input{width:100%;height:44px;box-sizing:border-box}
    main{padding-top:150px;min-width:1320px;height:230vh}</style>
    <header id="searchform"><form><a id="logo">Pesquisa</a><input></form></header>
    <main id="main">Resultados</main>`,
    }),
  );
  await size(1883);
  await p.goto("https://www.google.com/search?q=teste");
  await click("Discord");
  const searchFits = ([left, right]) => {
    const rect = (s) => document.querySelector(s).getBoundingClientRect();
    return (
      Math.abs(rect("#main").left - left) < 1 &&
      Math.abs(
        rect("#main").right - document.documentElement.clientWidth + right,
      ) < 1 &&
      rect("#logo").left >= left &&
      rect("#logo").right <= rect("input").left &&
      rect("input").right <= innerWidth - right + 1 &&
      scrollX === 0
    );
  };
  await click("Mover barra para a esquerda");
  await until(p, searchFits, [773, 0]);
  await p.evaluate(() => scrollTo(1000, 550));
  await p.waitForTimeout(370);
  await until(p, searchFits, [773, 0]);
  await p.locator("input").click();
  await p.keyboard.type("teclado");
  assert.equal(await p.locator("input").inputValue(), "teclado");
  await click("Mover barra para a direita");
  await until(p, searchFits, [0, 773]);
  await click("Discord");
  console.log(
    "OK cabeçalho da busca e campo de texto com o Discord fixado nos dois lados",
  );
  await click("Ocultar barra do Orla");
  await until(
    p,
    () =>
      document.documentElement.getBoundingClientRect().left === 0 &&
      document.querySelector("#logo").getBoundingClientRect().left < 0,
  );
  console.log(
    "OK transmissão ao vivo, título, canal e chat com app de 727 px, nos dois lados",
  );
  console.log(
    "OK barra fora do vídeo, título e descrição nos dois lados, painel fixo, rolagem, remontagem, tela cheia, 100vw e navegação",
  );
} finally {
  await close();
}
