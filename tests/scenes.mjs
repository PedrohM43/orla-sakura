import assert from "node:assert/strict";
import fs from "node:fs";
import { localPanel } from "./integrated-fixture.mjs";
import { railButton } from "./pane-controls.mjs";
import { movingPicture, newClip } from "./movie-fixture.mjs";
import { until } from "./until.mjs";

const { ctx, home, close, snapshot } = await localPanel();
const movie = "https://video.orla.test/";
const folder = "artifacts/cenas";
fs.mkdirSync(folder, { recursive: true });
ctx.setDefaultTimeout(8000);
const errors = [];
const listen = (p) => p.on("pageerror", (err) => errors.push(err.message));
listen(home);
ctx.on("page", listen);
let p = home;
const shot = async (name) => {
  await p.waitForTimeout(260);
  await p.screenshot({ path: folder + "/" + name + ".png" });
};
const click = async (name) => railButton(p, name);
const state = () =>
  home.evaluate(async () => {
    const { id } = await chrome.windows.getCurrent();
    const data = await chrome.storage.session.get([
      "drawer:" + id,
      "player:" + id,
    ]);
    const tabs = await chrome.tabs.query({ windowId: id });
    return {
      ws: data["drawer:" + id],
      player: data["player:" + id]?.id,
      moments: data["player:" + id]?.moments,
      momentNames: data["player:" + id]?.momentNames,
      muted: tabs.find((t) => t.active)?.mutedInfo?.muted,
    };
  });
const waitFor = async (pred, why) => {
  const start = performance.now();
  while (performance.now() - start < 7600) {
    const s = await state();
    if (pred(s)) return s;
    await p.waitForTimeout(65);
  }
  throw Error(why + ": " + JSON.stringify(await state()));
};
const selected = (id) =>
  waitFor((s) => s.ws?.sceneRun?.active === id, "cena " + id);
try {
  await ctx.route(/^https?:/, (route) =>
    route.request().url() === movie
      ? route.fulfill({
          contentType: "text/html",
          headers: {
            "Content-Security-Policy":
              "default-src 'none'; media-src blob:;style-src 'unsafe-inline';frame-ancestors 'none'",
          },
          body: '<!doctype html><meta charset="utf-8"><title>Maré Alta</title><style>body{background:#171320;color:white;font:16px Segoe UI;margin:0}header{position:fixed;inset:0 0 auto;height:54px;background:#342344;display:flex;align-items:center;padding:0 20px}main{padding:80px 20px}section{position:relative;width:min(640px,100%)}video{display:block;width:100%}#layer{position:absolute;inset:0}textarea{display:block;width:65%;padding:10px;margin-top:14px;background:#32243e;border-radius:9px;color:white}</style><header>Maré Alta · Orla Studio</header><main><section><video muted playsinline loop></video><div id="layer"></div></section><textarea></textarea></main>',
        })
      : route.abort(),
  );
  await home.setViewportSize({ width: 1366, height: 805 });
  await railButton(p, "Espaços de trabalho", "right");
  await click("Trabalho");
  await selected("work");
  const notes = home.locator(".scene-book textarea");
  await notes.fill("Caderno preservado");
  await home
    .getByRole("textbox", { name: "Nova tarefa" })
    .fill("Revisar as notas");
  await home.getByRole("button", { name: "Adicionar tarefa" }).click();
  await home.getByRole("checkbox", { name: /Revisar/ }).waitFor();
  await shot("caderno");
  await click("Cinema");
  await selected("cinema");
  await click("Trabalho");
  await until(
    home,
    () =>
      document.querySelector(".scene-book textarea")?.value ===
      "Caderno preservado",
  );
  await home.getByRole("checkbox", { name: /Revisar/ }).waitFor();
  await click("Sair das Cenas e restaurar divisão");
  await waitFor((s) => !s.ws?.sceneRun, "restaurar");
  console.log("OK Sakura, tarefas e anotações.");
  p = await ctx.newPage();
  await p.setViewportSize({ width: 1440, height: 860 });
  await newClip(ctx, movie, p);
  const original = await snapshot();
  await p.locator("textarea").fill("Texto local de teste");
  await railButton(p, "Espaços de trabalho", "right");
  await until(
    p,
    () => document.querySelector("header").getBoundingClientRect().y === 50,
  );
  await click("Conversar");
  await selected("chat");
  await click("Usar vídeo desta página");
  const started = await waitFor((s) => !!s.player, "Player na mesma aba");
  const chat = await movingPicture(p);
  assert.ok(chat.x >= 345 && chat.y >= 49, JSON.stringify(chat));
  await shot("conversar");
  await click("Trabalho");
  await waitFor(
    (s) => s.ws.sceneRun.active === "work" && s.muted,
    "silenciar só o Player",
  );
  const work = await movingPicture(p);
  assert.ok(work.x > chat.x && work.w < chat.w, JSON.stringify({ work, chat }));
  const book = () => p.frames().find((f) => f.url().includes("surface.html"));
  await until(p, () => true);
  const frame =
    book() ??
    (await p.waitForEvent("framenavigated", {
      predicate: (f) => f.url().includes("surface.html"),
    }));
  const area = frame.getByRole("textbox", { name: "Minhas notas" });
  await area.waitFor();
  await until(
    frame,
    () => document.querySelector("textarea")?.value === "Caderno preservado",
  );
  await area.fill("O trem parte ao pôr do sol.");
  await click("Marcar momento");
  const { moments } = await waitFor(
    (s) => s.moments?.length === 1,
    "salvar momento",
  );
  const label = "0:" + String(moments[0]).padStart(2, "0");
  await click("Ir para " + label);
  await click("Nomear momento em " + label);
  await p.keyboard.insertText("Descartar");
  await p.keyboard.press("Escape");
  await click("Nomear momento em " + label);
  await p.keyboard.insertText("A estação");
  await p.keyboard.press("Enter");
  await waitFor(
    (s) => s.momentNames?.[moments[0]] === "A estação",
    "nome do momento",
  );
  await click("Ir para " + label + " · A estação");
  await shot("trabalho");
  await click("Inverter lados");
  await waitFor((s) => s.ws.side === "right", "inverter lados");
  const swapped = await movingPicture(p);
  assert.ok(swapped.x < 5);
  await click("Salvar cena");
  await click("Cinema");
  await waitFor(
    (s) => s.ws.sceneRun.active === "cinema" && !s.muted,
    "restaurar áudio",
  );
  const big = await movingPicture(p);
  assert.ok(big.w > chat.w && big.y >= 49, JSON.stringify(big));
  await shot("cinema");
  assert.equal((await state()).player, started.player);
  const position = await p.locator("video").evaluate((v) => ({
    count: v.getVideoPlaybackQuality().totalVideoFrames,
    playing: !v.paused,
  }));
  assert.ok(position.playing && position.count > 4);
  await click("Trabalho");
  await waitFor(
    (s) => s.ws.side === "right" && s.muted,
    "restaurar cena salva",
  );
  await movingPicture(p);
  await until(
    book(),
    () =>
      document.querySelector("textarea")?.value ===
      "O trem parte ao pôr do sol.",
  );
  assert.deepEqual((await state()).moments, moments);
  assert.equal((await state()).momentNames?.[moments[0]], "A estação");
  await click("Remover marca em " + label);
  await waitFor(
    (s) => s.moments?.length === 0 && !s.momentNames?.[moments[0]],
    "remover momento",
  );
  await click("Ver página");
  await waitFor((s) => s.ws.sceneRun.stage === false, "voltar à página");
  await click("Ampliar vídeo");
  await movingPicture(p);
  await click("Restaurar som anterior");
  await waitFor((s) => !s.muted, "ligar som");
  await click("Nova cena");
  await p.keyboard.type("Meu estudo");
  await p.keyboard.press("Enter");
  await waitFor(
    (s) => s.ws.sceneRun.active?.startsWith("view-"),
    "salvar cena com nome",
  );
  const saved = await home.evaluate(
    async () =>
      (await chrome.storage.local.get("orla.views.v1:personal"))[
        "orla.views.v1:personal"
      ],
  );
  assert.equal(saved.at(-1).name, "Meu estudo");
  assert.ok(
    !/https:|video\.orla|Texto local|parte ao|sceneRun|moments/.test(
      JSON.stringify(saved),
    ),
  );
  await click("Excluir cena");
  await p.keyboard.press("Shift+Tab");
  await p.keyboard.press("Enter");
  await waitFor((s) => !s.ws.sceneRun.active, "excluir cena");
  await click("Cinema");
  await selected("cinema");
  await p.keyboard.press("Escape");
  await waitFor((s) => !s.ws?.sceneRun && !s.muted, "restaurar ao sair");
  assert.equal(
    await p.locator("textarea").inputValue(),
    "Texto local de teste",
  );
  assert.deepEqual(await snapshot(), original);
  assert.equal((await state()).player, started.player);
  await until(
    p,
    () => document.querySelector("header").getBoundingClientRect().y === 0,
  );
  assert.deepEqual(errors, []);
  console.log(
    "OK cenas no site, vídeo contínuo, posições, áudio, rascunho, salvar, excluir e Esc. Nenhuma aba ou janela criada.",
  );
} catch (e) {
  console.error(errors, await state().catch(() => null));
  await shot("erro").catch(() => {});
  throw e;
} finally {
  await close();
}
