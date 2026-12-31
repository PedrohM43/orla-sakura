// Private and regular windows in the same disposable profile, no external traffic.
import assert from "node:assert/strict";
import { privateBrowser, privateWindow } from "./private-browser.mjs";
import { until } from "./until.mjs";
import { railButton } from "./pane-controls.mjs";
import { movingPicture, newClip, send } from "./movie-fixture.mjs";
const { ctx, page, close } = await privateBrowser({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
});
const film = "https://filme.privado.orla.test/",
  site = "https://leitura.privado.orla.test/";
try {
  await page.evaluate(async () => {
    const { prefs } = await chrome.storage.local.get("prefs");
    await chrome.storage.local.set({
      prefs: { ...prefs, slimRail: true, smartFocus: true },
    });
  });
  const secret = await privateWindow(ctx, page);
  const id = await secret.evaluate(
    async () => (await chrome.windows.getCurrent()).id,
  );
  const open = async () => {
    const pending = ctx.waitForEvent("page", { timeout: 12000 });
    await secret.evaluate(async (windowId) => {
      await chrome.tabs.create({ url: "about:blank", windowId });
    }, id);
    const tab = await pending;
    await tab.route("https://**/*", (route) => {
      const url = route.request().url();
      if (url !== film && url !== site) return route.abort();
      return route.fulfill({
        contentType: "text/html",
        body:
          "<!doctype html><title>Conteúdo local</title><style>body{margin:0}section{position:relative;width:640px;height:360px}#layer{position:absolute;inset:0}video{display:block;width:100%}</style>" +
          (url === film
            ? '<section><video muted playsinline loop></video><div id="layer"></div></section>'
            : "<main>Leitura</main>"),
      });
    });
    await tab.bringToFront();
    return tab;
  };
  const reader = await open();
  await reader.goto(site);
  const left = () =>
    reader.locator("main").evaluate((n) => n.getBoundingClientRect().left);
  await until(
    reader,
    () => document.querySelector("main").getBoundingClientRect().left === 34,
    undefined,
    { timeout: 8000 },
  );
  const movie = await newClip(ctx, film, await open());
  await until(
    movie,
    () =>
      document.querySelector("video").getVideoPlaybackQuality()
        .totalVideoFrames > 2,
  );
  await send(movie);
  await until(
    reader,
    () =>
      !document.hidden &&
      document.querySelector("main").getBoundingClientRect().left > 215,
    undefined,
    { timeout: 10000 },
  );
  await movingPicture(reader);
  const before = await left();
  const sound = async (a, b) =>
    until(
      secret,
      async ([site, film, a, b]) => {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        return (
          tabs.find((t) => t.url === site)?.mutedInfo.muted === a &&
          tabs.find((t) => t.url === film)?.mutedInfo.muted === b
        );
      },
      [site, film, a, b],
      { timeout: 6000 },
    );
  await railButton(reader, "Som acompanha o foco");
  await railButton(reader, "Focar Player");
  await sound(true, false);
  await movingPicture(reader);
  assert.ok((await left()) > before);
  await railButton(reader, "Focar Página");
  await sound(false, true);
  assert.ok((await left()) < before);
  const check = async () =>
    assert.equal(
      await page.evaluate(async (owner) => {
        const d = JSON.stringify([
          await chrome.storage.local.get(null),
          await chrome.storage.session.get(null),
        ]);
        const tabs = await chrome.tabs.query({});
        return (
          !tabs.some((t) => t.incognito || t.mutedInfo.muted) &&
          !d.includes("privado.orla.test") &&
          !d.includes("focus-muted:" + owner) &&
          !d.includes("drawer:" + owner) &&
          !d.includes("player:" + owner)
        );
      }, id),
      true,
    );
  await check();
  await reader.keyboard.press("Escape");
  await sound(false, false);
  assert.equal(await left(), before);
  await movie.close();
  await reader.close();
  await secret.close();
  await check();
  console.log(
    "OK guia anônima, barra fina, Esc, alternância de áudio e isolamento do perfil comum.",
  );
} finally {
  await close();
}
