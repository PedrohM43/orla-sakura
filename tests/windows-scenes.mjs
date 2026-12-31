// Run only from windows-panel.py --integrated --scenes on its own Win32 desktop.
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { setTimeout as wait } from "node:timers/promises";
import { railButton } from "./pane-controls.mjs";
import { newClip, movingPicture } from "./movie-fixture.mjs";
import { until } from "./until.mjs";

export async function exerciseScenes({ ctx, home, native, shot, signal }) {
  const movie = "https://filme.orla.test/";
  const plan = "orla.rail.v1:personal";
  const sockets = new Set();
  const server = createServer((s) => {
    sockets.add(s);
    s.on("error", () => {});
  });
  await new Promise((ok, fail) =>
    server.once("error", fail).listen(0, "127.0.0.1", ok),
  );
  try {
    ctx.setDefaultTimeout(10000);
    const toolbar = await railButton(home, "Espaços de trabalho", false);
    await home.evaluate(
      async (url) => {
        const apps = [
          {
            id: "whatsapp",
            name: "WhatsApp",
            url: "https://web.whatsapp.com/",
          },
          {
            id: "instagram",
            name: "Instagram",
            url: "https://www.instagram.com/",
          },
          { id: "custom-local", name: "Caderno", url },
        ];
        const chat = {
          id: "chat",
          name: "Conversar",
          side: "left",
          openSide: "right",
          width: 355,
          app: "custom-local",
          pinned: true,
          stage: true,
        };
        await chrome.storage.local.set({
          apps,
          "orla.views.v1:personal": [chat],
        });
      },
      "https://127.0.0.1:" + server.address().port + "/",
    );
    await railButton(home, "Caderno", false);
    await railButton(home, "Configurações da barra");
    const slider = home.getByRole("slider", { name: "Largura da barra" });
    await slider.press("Home");
    const width = async (wanted) => {
      const end = performance.now() + 6500;
      let slot;
      do {
        slot = await railButton(home, "Espaços de trabalho", false);
        if (slot.width === wanted) break;
        await wait(90);
      } while (performance.now() < end);
      assert.equal(slot.width, wanted);
      assert.equal(slot.toolbar, toolbar.toolbar);
    };
    await width(32);
    await slider.press("End");
    await width(72);
    await slider.press("Home");
    for (let i = 0; i < 7; i++) await slider.press("ArrowRight");
    await width(39);
    await railButton(home, "Adicionar aplicativo");
    await home.getByRole("button", { name: "Nova pasta", exact: true }).click();
    const edit = home.getByLabel("Nome da pasta", { exact: true });
    await edit.fill("Redes");
    await edit.press("Enter");
    await railButton(home, "Pasta Redes · 0", false);
    await wait(220);
    await native("Instagram", false, "Pasta Redes · 0");
    await until(
      home,
      async (key) =>
        (await chrome.storage.local.get(key))[key]?.folders?.[0]?.items[0] ===
        "instagram",
      plan,
      { timeout: 6500 },
    );
    await railButton(home, "Pasta Redes · 1");
    await until(
      home,
      async () =>
        !(
          await chrome.storage.session.get(
            "drawer:" + (await chrome.windows.getCurrent()).id,
          )
        )["drawer:" + (await chrome.windows.getCurrent()).id]?.expanded,
    );
    await railButton(home, "Pasta Redes · 1");
    await railButton(home, "Instagram", false);
    await shot("pastas", home);
    await railButton(home, "Adicionar aplicativo");
    const moviePage = await ctx.newPage();
    await moviePage.route(movie, (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><style>body{margin:0}section{width:640px;position:relative}video{width:100%}#layer{position:absolute;inset:0}</style><title>Entardecer</title><section><video muted playsinline loop></video><div id="layer"></div></section><textarea></textarea>',
      }),
    );
    await newClip(ctx, movie, moviePage);
    const click = (name) => railButton(moviePage, name);
    const draft = moviePage.locator("textarea");
    await draft.fill("Rascunho da página");
    const before = await railButton(moviePage, "Espaços de trabalho", false);
    await railButton(moviePage, "Espaços de trabalho", "right");
    await click("Trabalho");
    await click("Usar vídeo desta página");
    const work = await movingPicture(moviePage);
    const after = await railButton(moviePage, "Espaços de trabalho", false);
    assert.equal(after.toolbar, toolbar.toolbar);
    assert.ok(
      after.y > before.y + 28,
      "Cenas should reserve the top of the native menu",
    );
    assert.ok(work.x >= 38 + 300 && work.y >= 49);
    const surface = async () => {
      const frame = moviePage
        .frames()
        .find((f) => f.url().includes("surface.html"));
      return (
        frame ??
        moviePage.waitForEvent("framenavigated", {
          predicate: (f) => f.url().includes("surface.html"),
        })
      );
    };
    const note = (await surface()).getByRole("textbox", {
      name: "Minhas notas",
    });
    await note.fill("Fazer a revisão depois do pôr do sol.");
    await click("Marcar momento");
    const point = await until(home, async () => {
      const id = (await chrome.windows.getCurrent()).id;
      const key = "player:" + id;
      const moments = (await chrome.storage.session.get(key))[key]?.moments;
      return moments?.length ? moments : null;
    });
    const time = "0:" + String(point[0]).padStart(2, "0");
    await click("Nomear momento em " + time);
    await moviePage.keyboard.insertText("A estação");
    await moviePage.keyboard.press("Enter");
    await railButton(moviePage, "Ir para " + time + " · A estação", false);
    await shot("trabalho", moviePage);
    await click("Cinema");
    const big = await movingPicture(moviePage);
    assert.ok(big.w > work.w && big.y >= 49);
    await shot("cinema", moviePage);
    await click("Conversar");
    const test = async (name, side) => {
      const frame = await surface();
      await frame
        .getByRole("button", { name: "Ajustar zoom de Caderno", exact: true })
        .waitFor();
      const handle = await frame.frameElement();
      const dims = await moviePage.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
      }));
      const pic = await movingPicture(moviePage);
      const box = await handle.boundingBox();
      assert.ok(Math.abs(box.y - 50) < 2);
      assert.ok(
        side === "left"
          ? pic.x >= box.x + box.width - 1
          : pic.x + pic.w <= box.x + 1,
      );
      // The first WebView2 instance starts asynchronously after the
      // surface and video are already visible.
      const deadline = performance.now() + 14500;
      while (!sockets.size && performance.now() < deadline) await wait(120);
      assert.ok(sockets.size > 0, "O painel nativo não abriu o destino local.");
      await signal(
        JSON.stringify({
          name,
          x: box.x,
          y: box.y + 56,
          w: box.width,
          h: box.height - 56,
          ...dims,
        }),
      );
    };
    await test("app-cena", "left");
    await click("Inverter lados");
    await railButton(moviePage, "Mover barra para a esquerda", false);
    await test("app-invertido", "right");
    await click("Cinema");
    await movingPicture(moviePage);
    await signal("recolhido");
    await click("Sair das Cenas e restaurar divisão");
    await until(
      moviePage,
      () => document.querySelector("textarea").value === "Rascunho da página",
    );
    await until(
      home,
      async () =>
        !(
          await chrome.storage.session.get(
            "drawer:" + (await chrome.windows.getCurrent()).id,
          )
        )["drawer:" + (await chrome.windows.getCurrent()).id]?.sceneRun,
    );
    assert.equal(ctx.pages().length, 2);
    return {
      widths: [32, 72, 39],
      drag: true,
      work,
      cinema: big,
      app: true,
      player: true,
      toolbar: true,
    };
  } finally {
    server.close();
    for (const s of sockets) s.destroy();
  }
}
