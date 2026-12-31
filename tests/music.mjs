// Local-only media fixtures. No account, streaming requests or remote art.
import { browser, origin } from "./browser.mjs";
import { privateBrowser, privateWindow } from "./private-browser.mjs";
import { clickInPanel, railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";

const off = process.argv.includes("--private");
const options = { args: ["--host-resolver-rules=MAP * ~NOTFOUND"] };
const { ctx, page, close } = await (off
  ? privateBrowser(options)
  : browser(options));
const services = [
  ["Spotify", "https://open.spotify.com/", "https://i.scdn.co/image/local"],
  [
    "Deezer",
    "https://www.deezer.com/",
    "https://cdn-images.dzcdn.net/album/local",
  ],
  ["YouTube Music", "https://music.youtube.com/", "https://i.ytimg.com/test"],
  [
    "Apple Music",
    "https://music.apple.com/",
    "https://is1-ssl.mzstatic.com/test",
  ],
  ["SoundCloud", "https://soundcloud.com/", "https://i1.sndcdn.com/test"],
  [
    "Amazon Music",
    "https://music.amazon.com/",
    "https://m.media-amazon.com/test",
  ],
];
const reader = "https://leitura.orla.test/";
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).click({ timeout: 6500 });
const snap = async (p, name) => {
  if (!off) await p.screenshot({ path: "artifacts/music-" + name + ".png" });
};
const cover = fs.readFileSync("assets/chuva-noturna.png");
const deezer = fs.readFileSync("tests/deezer-controls.html", "utf8");
const artwork = ["luar", "solar", "sakura"].map((file) =>
  fs.readFileSync("assets/" + file + ".png"),
);
const queue = [
  ["Pôr do sol", "3:17"],
  ["Entre nuvens", "4:14"],
  ["Luzes na cidade", "3:33"],
]
  .map(
    ([title, duration], i) =>
      '<div data-testid="tracklist-row"><img src="https://i.scdn.co/image/test-' +
      i +
      '.png" width=32 height=32><a href="/track/' +
      i +
      '">' +
      title +
      '</a><a href="/artist/1">Orla</a><button data-testid="play-button">Iniciar</button><span class="duration">' +
      duration +
      "</span></div>",
  )
  .join("");
async function demo(source, asset) {
  await source.evaluate(async (art) => {
    const media = window.localTrack || document.querySelector("audio");
    const pcm = new Uint8Array(44 + 8000 * 152);
    pcm.fill(128, 44);
    const dv = new DataView(pcm.buffer);
    const text = (pos, txt) => pcm.set(new TextEncoder().encode(txt), pos);
    text(0, "RIFF");
    dv.setUint32(4, pcm.length - 8, true);
    text(8, "WAVEfmt ");
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, 8000, true);
    dv.setUint32(28, 8000, true);
    dv.setUint16(32, 1, true);
    dv.setUint16(34, 8, true);
    text(36, "data");
    dv.setUint32(40, pcm.length - 44, true);
    media.src = URL.createObjectURL(new Blob([pcm], { type: "audio/wav" }));
    media.volume = 0.72;
    await media.play();
    media.currentTime = 43;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: "Chuva em Tóquio",
      artist: "Faixa de teste",
      album: "Orla",
      artwork: [{ src: art, sizes: "360x360" }],
    });
    for (const b of document.querySelectorAll("button[data-testid]"))
      b.addEventListener("click", () => {
        document.body.dataset.last = b.dataset.testid;
        b.setAttribute("aria-pressed", "true");
      });
  }, asset);
}
try {
  await page.waitForURL(origin + "index.html");
  const home = off ? await privateWindow(ctx, page, false) : page;
  await home.setViewportSize({ width: 1320, height: 823 });
  let loads = 0;
  await ctx.route(/^https?:/, (route) => {
    const req = route.request(),
      url = req.url();
    const art = /^https:\/\/i\.scdn\.co\/image\/test-([012])\.png$/.exec(url);
    if (art)
      return route.fulfill({
        body: artwork[+art[1]],
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    if (req.resourceType() === "image" && services.some((s) => s[2] === url))
      return route.fulfill({
        body: cover,
        contentType: "image/png",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    if (url === reader)
      return route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><style>body{margin:0}footer{position:fixed;bottom:0;left:0;right:0;background:#303046;color:white;height:55px}</style><input><footer>Fim da página</footer>",
      });
    if (!services.some((s) => s[1] === url)) return route.abort();
    loads++;
    const controls =
      '<div data-testid="now-playing-bar"><button data-testid="control-button-skip-forward">Próxima</button><button data-testid="control-button-skip-back">Anterior</button><button data-testid="control-button-shuffle">Aleatório</button><button data-testid="control-button-repeat">Repetir</button><button data-testid="control-button-heart">Curtir</button></div>';
    return route.fulfill({
      contentType: "text/html",
      body:
        "<!doctype html><meta charset=utf-8><audio controls></audio>" +
        (url === services[0][1]
          ? controls + '<aside data-testid="queue-panel">' + queue + "</aside>"
          : url === services[1][1]
            ? deezer
            : ""),
    });
  });
  const open = async (url) => {
    const launch = ctx.waitForEvent("page");
    await home.evaluate(
      async (url) =>
        await chrome.tabs.create({
          url,
          windowId: (await chrome.windows.getCurrent()).id,
        }),
      url,
    );
    const p = await launch;
    await p.waitForURL(url);
    await p.bringToFront();
    return p;
  };
  const source = await open(services[0][1]);
  await demo(source, services[0][2]);
  const stamp = await source.evaluate(() => performance.timeOrigin);
  await home.bringToFront();
  await click(home, "Orla Music");
  await home.locator(".song-services").waitFor({ timeout: 6000 });
  await snap(home, "escolha");
  await home
    .locator(".song-services button")
    .filter({ hasText: "Spotify" })
    .first()
    .click();
  try {
    await until(
      home,
      () =>
        document.querySelector(".song-names strong")?.innerText ===
        "Chuva em Tóquio",
      null,
      { timeout: 6000 },
    );
  } catch (e) {
    console.log(
      await home.evaluate(() => document.querySelector(".songs")?.innerText),
    );
    console.log(
      await home.evaluate(() =>
        chrome.runtime.sendMessage({
          cmd: "orla-music-control",
          command: "status",
          value: 0,
        }),
      ),
    );
    await snap(home, "erro");
    throw e;
  }
  await until(
    home,
    () =>
      document.querySelector(".song-sleeve>.song-cover img")?.naturalWidth > 0,
    null,
    { timeout: 6000 },
  );
  await until(
    home,
    () =>
      document.querySelector(".song-next")?.innerText.includes("11:04") &&
      [...document.querySelectorAll(".song-row img")].filter(
        (x) => x.naturalWidth > 0,
      ).length === 3,
    null,
    { timeout: 6500 },
  );
  await snap(home, "player");
  await click(home, "Pausar música");
  await until(source, () => document.querySelector("audio").paused, null, {
    timeout: 3500,
  });
  await click(home, "Reproduzir música");
  await until(source, () => !document.querySelector("audio").paused, null, {
    timeout: 3500,
  });
  await click(home, "Próxima faixa");
  await until(
    source,
    () => document.body.dataset.last === "control-button-skip-forward",
    null,
    { timeout: 3500 },
  );
  await home.getByLabel("Volume da música").fill("40");
  await until(
    source,
    () => document.querySelector("audio").volume === 0.4,
    null,
    { timeout: 3500 },
  );
  await click(home, "Silenciar música");
  await until(source, () => document.querySelector("audio").muted, null, {
    timeout: 4000,
  });
  await click(home, "Ativar som da música");
  await until(
    source,
    () =>
      !document.querySelector("audio").muted &&
      document.querySelector("audio").volume === 0.4,
    null,
    { timeout: 4000 },
  );
  await home.getByLabel("Posição da música").fill("37");
  await until(
    source,
    () => Math.abs(document.querySelector("audio").currentTime - 37) < 2,
    null,
    { timeout: 3500 },
  );
  await home.getByText("Pôr do sol").click({ timeout: 3500 });
  await until(
    source,
    () => document.body.dataset.last === "play-button",
    null,
    { timeout: 3500 },
  );
  await click(home, "Rodapé");
  await home
    .locator(".song-footer .song-names strong")
    .getByText("Chuva em Tóquio")
    .or(
      home
        .locator(".song-footer .song-names strong")
        .filter({ hasText: "Chuva em Tóquio" }),
    )
    .first()
    .waitFor({ timeout: 4500 });
  await snap(home, "rodape");
  for (const width of [1000, 760, 645, 476, 390, 320]) {
    await home.setViewportSize({ width, height: 640 });
    await until(
      home,
      () => {
        const slot = document
          .querySelector(".music-slot.footer")
          ?.getBoundingClientRect();
        const wall = document
          .querySelector(".home-canvas")
          ?.getBoundingClientRect();
        const buttons = [
          ...document.querySelectorAll(
            ".song-footer .song-modes button,.song-footer .song-play",
          ),
        ];
        return (
          slot &&
          Math.abs(innerWidth - slot.right) < 2 &&
          Math.abs(innerHeight - slot.bottom) < 2 &&
          wall.bottom <= slot.top + 1 &&
          buttons.length === 3 &&
          buttons.every((n) => {
            const r = n.getBoundingClientRect();
            return (
              r.x >= slot.left &&
              r.right <= slot.right + 1 &&
              r.bottom <= slot.bottom &&
              r.height > 10
            );
          })
        );
      },
      undefined,
      { timeout: 4000 },
    );
  }
  await home.setViewportSize({ width: 1320, height: 823 });
  const article = await open(reader);
  await until(
    article,
    () =>
      document.querySelector("footer").getBoundingClientRect().bottom <=
      innerHeight - 68,
    undefined,
    { timeout: 6000 },
  );
  const music = async (p, mode) => {
    for (let attempt = 0; attempt < 90; attempt++) {
      for (const frame of p.frames()) {
        if (
          frame.url().startsWith(origin + "surface.html") &&
          !frame.isDetached() &&
          (await frame
            .locator(".song-" + mode)
            .count()
            .catch(() => 0))
        )
          return frame;
      }
      await p.waitForTimeout(75);
    }
    throw Error("Sem controles de música na página");
  };
  const bar = await music(article, "footer");
  await railButton(article, "Discord");
  const insets = async () => await (await bar.frameElement()).boundingBox();
  const drawer = async () =>
    article
      .frames()
      .find((f) => f !== bar && f.url().startsWith(origin + "surface.html"));
  let side;
  for (let i = 0; i < 100; i++) {
    side = await drawer();
    if (
      side &&
      (await side
        .locator(".orla-drawer")
        .count()
        .catch(() => 0))
    )
      break;
    await article.waitForTimeout(60);
  }
  assert.ok(side, "painel do Discord ao lado do rodapé");
  await side
    .getByRole("button", { name: "Recolher aplicativo", exact: true })
    .waitFor({ timeout: 5000 });
  const appBox = await (await side.frameElement()).boundingBox();
  const bounds = await insets();
  assert.ok(
    bounds.x >= appBox.x + appBox.width - 2,
    "rodapé não cobre app fixado",
  );
  assert.ok(
    await bar
      .locator(".song-footer .song-names strong")
      .filter({ hasText: "Chuva em Tóquio" })
      .count(),
  );
  await clickInPanel(
    side.getByRole("button", { name: "Recolher aplicativo", exact: true }),
  );
  for (
    let i = 0;
    i < 100 &&
    (!side.isDetached() ||
      (await insets()).width < bounds.width + appBox.width - 2);
    i++
  )
    await article.waitForTimeout(50);
  assert.ok(side.isDetached(), "fechamento do painel confirmado");
  assert.ok(
    Math.abs((await insets()).width - bounds.width - appBox.width) <= 2,
    "rodapé se expande ao fechar a lateral",
  );
  await click(bar, "Ocultar");
  await until(
    article,
    () =>
      document.querySelector("footer").getBoundingClientRect().bottom ===
      innerHeight,
  );
  await article.locator("input").fill("navegando");
  await railButton(article, "Orla Music");
  const glance = await music(article, "quick");
  await article.locator("input").click();
  for (let i = 0; !glance.isDetached() && i < 70; i++)
    await article.waitForTimeout(50);
  assert.ok(glance.isDetached(), "dismiss with outside click");
  await railButton(article, "Orla Music");
  const controls = await music(article, "quick");
  await click(controls, "No Player");
  const expanded = await music(article, "player");
  await click(expanded, "Ocultar");
  for (let i = 0; !expanded.isDetached() && i < 90; i++)
    await article.waitForTimeout(50);
  assert.ok(expanded.isDetached(), "Player dismissed before switching tabs");
  await home.bringToFront();
  await home.locator(".songs").waitFor({ state: "hidden", timeout: 6000 });
  await click(home, "Orla Music");
  await home
    .locator(".song-quick .song-names strong")
    .filter({ hasText: "Chuva em Tóquio" })
    .waitFor({ timeout: 8000 });
  await snap(home, "rapido");
  await click(home, "Fechar controles");
  await home.locator(".songs").waitFor({ state: "hidden", timeout: 5000 });
  assert.equal(await source.evaluate(() => performance.timeOrigin), stamp);
  assert.equal(
    await source.evaluate(() => document.querySelector("audio").paused),
    false,
  );
  assert.equal(loads, 1);
  assert.equal(await article.locator("input").inputValue(), "navegando");
  await click(home, "Orla Music");
  await click(home, "No Player");
  for (const [provider, url, art] of services.slice(1)) {
    await source.goto(url);
    await demo(source, art);
    await click(home, "Trocar serviço");
    await home
      .locator(".song-services button")
      .filter({ hasText: provider })
      .filter({ hasText: "Conectar aba aberta" })
      .click({ timeout: 5000 });
    await until(
      home,
      (p) =>
        document.querySelector(".song-service")?.textContent.includes(p) &&
        document.querySelector(".song-names strong")?.textContent ===
          "Chuva em Tóquio",
      provider,
      { timeout: 5000 },
    );
    if (provider === "Deezer") {
      const original = await source.evaluate(() => performance.timeOrigin);
      const timeline = async (p) => {
        await until(
          p,
          () => {
            const slider = document.querySelector(".song-time input");
            return (
              slider?.max === "152" &&
              slider.valueAsNumber > 10 &&
              !slider.disabled &&
              !document.querySelector(".song-play")?.disabled &&
              document
                .querySelector(".song-play")
                ?.getAttribute("aria-label") === "Pausar música"
            );
          },
          null,
          { timeout: 7500 },
        );
        const start = Number(
          await p.getByLabel("Posição da música").inputValue(),
        );
        await until(
          p,
          (v) => document.querySelector(".song-time input")?.valueAsNumber > v,
          start,
          { timeout: 5500 },
        );
      };
      await timeline(home);
      await snap(home, "deezer");
      await click(home, "Voltar aos serviços");
      await click(home, "Voltar ao Player");
      await click(home, "Navegar");
      await until(source, () => !document.hidden);
      const linked = await music(source, "player");
      await click(linked, "Voltar à página");
      await until(home, () => !document.hidden);
      await timeline(home);
      await click(home, "Próxima faixa");
      await until(
        source,
        () => document.body.dataset.transport === "next_track_button",
      );
      await click(home, "Rodapé");
      await home.locator(".song-footer").waitFor({ timeout: 4500 });
      await timeline(home);
      await home.getByLabel("Posição da música").fill("17");
      await until(
        source,
        () => localTrack.currentTime >= 17 && localTrack.currentTime < 23,
      );
      await home.getByLabel("Volume da música").fill("32");
      await until(source, () => localTrack.volume === 0.32);
      await snap(home, "deezer-rodape");
      await click(home, "Ocultar");
      await home.locator(".songs").waitFor({ state: "hidden", timeout: 5000 });
      const now = await source.evaluate(() => localTrack.currentTime);
      await until(source, (v) => localTrack.currentTime > v + 1, now, {
        timeout: 5500,
      });
      await click(home, "Orla Music");
      await home.locator(".song-quick").waitFor({ timeout: 4500 });
      await timeline(home);
      await snap(home, "deezer-rapido");
      await click(home, "Pausar música");
      await until(source, () => localTrack.paused);
      await click(home, "Reproduzir música");
      await until(source, () => !localTrack.paused);
      await click(home, "No Player");
      await timeline(home);
      assert.equal(
        await source.evaluate(() => performance.timeOrigin),
        original,
      );
      assert.equal(loads, 2);
      console.log(
        "OK Deezer desconectado do DOM, tempo nos três modos, avançar, posição, volume e navegação sem recarga",
      );
    }
  }
  await click(home, "Pausar e desconectar");
  await until(source, () => document.querySelector("audio").paused);
  assert.equal(loads, 6);
  if (off) {
    assert.ok(
      !(await page.evaluate(async () =>
        JSON.stringify(await chrome.storage.local.get(null)).includes(
          "Chuva em Tóquio",
        ),
      )),
    );
  }
  console.log(
    "OK seis origens locais, controles, capa, fila, volume, troca de guia, rodapé, segundo plano e sessão " +
      (off ? "anônima" : "comum"),
  );
} finally {
  await (close ? close() : ctx.close());
}
