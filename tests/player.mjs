// Manual approval of the preview comes first. Only the local, disposable
// browser below is used. No account, camera, microphone or external media.
import assert from "node:assert/strict";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { browser, origin } from "./browser.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const article = "https://leitura.orla.test/",
  movie = "https://video.orla.test/";

// Like a Twitch live player, deliver the video through a worker's
// MediaSourceHandle. Keep the buffer open and reuse only the local clip.
function liveWorker() {
  self.onmessage = ({ data }) => {
    const source = new MediaSource();
    source.onsourceopen = () => {
      const buffer = source.addSourceBuffer("video/webm; codecs=vp8");
      buffer.mode = "sequence";
      source.duration = Infinity;
      let remaining = 4;
      buffer.onupdateend = () => {
        if (--remaining > 0) buffer.appendBuffer(data);
      };
      buffer.appendBuffer(data);
    };
    const handle = source.handle;
    self.postMessage(handle, [handle]);
  };
}

export async function exercisePlayer(ctx, home, hooks = {}) {
  const progress = hooks.progress || console.log;
  const errors = [];
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
  const inventory = () =>
    home.evaluate(async () => {
      const owner = await chrome.windows.getCurrent({ populate: true });
      const list = await chrome.windows.getAll();
      return {
        tabs: owner.tabs.map((t) => t.id),
        windows: list.map((w) => w.id).sort(),
      };
    });
  const visible = (page) => until(page, () => !document.hidden);
  async function untilFrame(page) {
    const matches = (f) => f.url().split("#")[0] === origin + "surface.html";
    return (
      page.frames().find(matches) ||
      page.waitForEvent("framenavigated", { predicate: matches, timeout: 8000 })
    );
  }
  const currentPlayer = () =>
    home.evaluate(async () => {
      const key = "player:" + (await chrome.windows.getCurrent()).id;
      return (await chrome.storage.session.get(key))[key];
    });
  const stopped = () =>
    until(home, async () => {
      const key = "player:" + (await chrome.windows.getCurrent()).id;
      return !(await chrome.storage.session.get(key))[key];
    });
  // Check actual playback on the receiver. The generated clip alternates
  // between two shades of violet at (3, 3). No user page is ever sampled.
  async function movingPicture(page, settled = false) {
    const session = await ctx.newCDPSession(page);
    const end = performance.now() + 8500;
    const shades = [];
    try {
      while (performance.now() < end) {
        const { root } = await session.send("DOM.getDocument", {
          depth: -1,
          pierce: true,
        });
        const pending = [root];
        while (pending.length) {
          const n = pending.pop();
          pending.push(...(n.children || []), ...(n.shadowRoots || []));
          const attrs = n.attributes || [];
          if (n.nodeName !== "CANVAS" || !attrs.includes("film")) continue;
          const { object } = await session.send("DOM.resolveNode", {
            nodeId: n.nodeId,
          });
          try {
            const { result } = await session.send("Runtime.callFunctionOn", {
              objectId: object.objectId,
              functionDeclaration: `function () {
              const r = this.getBoundingClientRect();
              if (this.width <= 1 || !r.width || !r.height) return null;
              const red = this.getContext('2d').getImageData(3, 3, 1, 1).data[0];
              const dragging = this.getRootNode().host?.classList.contains("moving-player");
              const clock = this.getRootNode().querySelector(".clock")?.textContent;
              return { red, x:r.x, y:r.y, w:r.width, h:r.height, dragging, clock };
            }`,
              returnByValue: true,
            });
            if (result.value?.red > 50 && !(settled && result.value.dragging)) {
              shades.push(result.value.red);
              if (Math.max(...shades) - Math.min(...shades) > 35)
                return result.value;
            }
          } finally {
            await session.send("Runtime.releaseObject", {
              objectId: object.objectId,
            });
          }
        }
        await wait(83);
      }
      assert.fail("Vídeo sem movimento na página ativa: " + shades.slice(-12));
    } finally {
      await session.detach();
    }
  }
  async function send(page) {
    await page.locator("#layer").click({ button: "right" });
    await railButton(page, "Enviar para o Orla Player");
  }
  async function hover(page) {
    const b = await railButton(page, "Fechar e pausar", false);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    return b;
  }
  async function exercise() {
    await home.waitForURL(origin + "index.html");
    await ctx.route(/^https?:\/\//, (route) => {
      const url = route.request().url();
      if (url === movie + "live.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: "(" + liveWorker.toString() + ")()",
        });
      if (![article, movie].includes(url)) return route.abort();
      return route.fulfill({
        contentType: "text/html",
        headers: {
          "content-security-policy":
            "default-src 'none'; media-src blob:; style-src 'unsafe-inline'; frame-ancestors 'none'; require-trusted-types-for 'script'" +
            (url === movie ? "; worker-src 'self'" : ""),
        },
        body:
          "<!doctype html><meta charset=utf-8><title>" +
          (url === movie ? "Vídeo da viagem" : "O trem das seis") +
          "</title><style>body{margin:0;background:#faf9f5;color:#263a38;font:17px/1.6 Georgia}header{padding:22px 8%;border-bottom:1px solid #d8ded6;font-size:24px;font-weight:bold;font-style:italic}h1{font-size:46px;letter-spacing:-1.5px;font-weight:400;margin:6px 0 20px;padding:0 8%}article{margin:0 8%;max-width:640px}aside,small{display:block;padding:42px 8% 0;font:600 11px Segoe UI;letter-spacing:2px;text-transform:uppercase;color:#93533b}small{padding:30px 0 12px}textarea{background:#fff;border:1px solid #e0d9cc;border-radius:10px;font:16px/1.5 Segoe UI;padding:18px;width:90%;height:110px;color:#374745}section{position:relative;width:640px;height:360px}#layer{position:absolute;inset:0}video{display:block;width:100%}</style>" +
          (url === movie
            ? '<section><video muted playsinline loop></video><div id="layer"></div></section>'
            : '<header>Maré Alta</header><aside>Caderno de viagem &nbsp; / &nbsp; Costa Sul</aside><h1>O trem das seis</h1><article><p>Do alto da estação, a cidade já parecia pequena. Uma luz cor de pêssego atravessava as janelas do trem.</p><p>Guardei a passagem entre as folhas do caderno e fiquei olhando o sol se esconder atrás da serra.</p><small>Minhas anotações</small><textarea aria-label="Notas"></textarea></article>'),
      });
    });
    const reader = await ctx.newPage();
    await reader.goto(article);
    await railButton(reader, "Orla Player", false);
    await reader.getByLabel("Notas").fill("Página preservada");
    const clip = await ctx.newPage();
    await clip.goto(movie);
    await railButton(clip, "Orla Player", false);
    await clip.evaluate(async () => {
      const film = document.querySelector("video");
      film.muted = true;
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      const gc = canvas.getContext("2d");
      const stream = canvas.captureStream(24);
      const chunks = [];
      const recorder = new MediaRecorder(stream, {
        mimeType: "video/webm;codecs=vp8",
      });
      recorder.ondataavailable = (e) => chunks.push(e.data);
      const done = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = reject;
      });
      recorder.start();
      for (let i = 0; i < 55; i++) {
        const sky = gc.createLinearGradient(0, 0, 0, 270);
        sky.addColorStop(0, "#504593");
        sky.addColorStop(0.58, "#ed889e");
        sky.addColorStop(1, "#ffd89c");
        gc.fillStyle = sky;
        gc.fillRect(0, 0, 640, 360);
        gc.fillStyle = i % 12 < 6 ? "#572566" : "#ac75e9";
        gc.fillRect(0, 0, 10, 10);
        gc.fillStyle = "#fff2bc";
        gc.beginPath();
        gc.arc(416, 168, 60, 0, Math.PI * 2);
        gc.fill();
        for (let ridge = 0; ridge < 3; ridge++) {
          gc.fillStyle = ["#a35985", "#603f74", "#382d55"][ridge];
          gc.beginPath();
          gc.moveTo(0, 360);
          for (let x = 0; x <= 640; x += 4) {
            const t = x + i * (ridge + 1);
            const z =
              185 +
              ridge * 48 +
              28 * Math.sin(t * 0.015 + ridge * 2.9) +
              9 * Math.sin(t * 0.055) +
              3 * Math.sin(t * 0.19);
            gc.lineTo(x, z);
          }
          gc.lineTo(640, 360);
          gc.fill();
        }
        gc.fillStyle = "#221f3e";
        gc.fillRect(0, 294, 640, 12);
        for (let x = 0; x < 640; x += 96) gc.fillRect(x, 299, 11, 61);
        for (let k = 0; k < 6; k++) {
          const x = ((i * 12 + 113 * k) % 678) - 104;
          gc.fillStyle = "#292541";
          gc.fillRect(x, 254, 110, 39);
          gc.fillStyle = "#ffc7a0";
          for (let j = 0; j < 5; j++) gc.fillRect(x + 8 + 20 * j, 260, 13, 14);
        }
        await new Promise((resolve) => setTimeout(resolve, 45));
      }
      recorder.stop();
      await done;
      stream.getTracks().forEach((t) => t.stop());
      window.localClip = new Blob(chunks, { type: "video/webm" });
      film.src = URL.createObjectURL(window.localClip);
      await film.play();
      const markers = film.addTextTrack("chapters", "Viagem", "pt");
      markers.mode = "hidden";
      markers.addCue(new VTTCue(0, 1, "A estação"));
      markers.addCue(new VTTCue(1, 2.1, "O pôr do sol"));
      markers.mode = "disabled";
      document.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        document.body.dataset.original = "yes";
      });
    });
    const before = await inventory();
    await clip.mouse.click(920, 470, { button: "right" });
    assert.equal(
      await clip.locator("body").getAttribute("data-original"),
      "yes",
    );
    await clip.evaluate(() => delete document.body.dataset.original);
    await clip
      .locator("#layer")
      .click({ button: "right", modifiers: ["Shift"] });
    assert.equal(
      await clip.locator("body").getAttribute("data-original"),
      "yes",
    );
    await send(clip);
    await visible(reader);
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left > 270,
    );
    const info = await currentPlayer();
    assert.equal(info.floating, false);
    assert.equal(
      await clip.locator("video").evaluate((v) => v.textTracks[0].mode),
      "disabled",
    );
    assert.deepEqual(await inventory(), before);
    const first = await movingPicture(reader);
    assert.ok(first.w > 320 && first.h > 180);
    assert.ok(
      first.x + first.w <= (await reader.locator("h1").boundingBox()).x + 1,
    );
    progress(
      "Imagem em movimento na leitura, sem sobreposição nem novas abas.",
    );
    // Let the previous receiver pass the port retry window (0.4+0.8+1.2s).
    // Some Chromium surfaces can remain visible after losing the active tab.
    await home.bringToFront();
    await movingPicture(home);
    await wait(3100);
    await reader.bringToFront();
    await movingPicture(reader);
    assert.deepEqual(await inventory(), before);
    progress("O player acompanha a troca de aba e volta à página anterior.");
    await hover(reader);
    await railButton(reader, "Pausar");
    await until(clip, () => document.querySelector("video").paused);
    await railButton(reader, "Reproduzir");
    await until(clip, () => !document.querySelector("video").paused);
    await railButton(reader, "Ativar som");
    await until(clip, () => !document.querySelector("video").muted);
    await railButton(reader, "Silenciar");
    await until(clip, () => document.querySelector("video").muted);
    await reader.keyboard.press("k");
    await until(clip, () => document.querySelector("video").paused);
    await reader.keyboard.press("k");
    await until(clip, () => !document.querySelector("video").paused);
    progress("Pausa, reprodução, teclado e mudo na aba de origem.");
    await hover(reader);
    await railButton(reader, "Flutuar");
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left === 46,
    );
    assert.ok((await hover(reader)).x > 650);
    const small = await movingPicture(reader);
    await hooks.floating?.(reader);
    await hover(reader);
    await railButton(reader, "Ampliar");
    const big = await movingPicture(reader);
    assert.ok(big.w > small.w);
    await railButton(reader, "Reduzir");
    const start = await movingPicture(reader);
    await reader.mouse.move(start.x + start.w / 2, start.y + start.h / 2);
    await reader.mouse.down();
    await reader.mouse.move(250, 760, { steps: 12 });
    await reader.mouse.up();
    const moved = await movingPicture(reader);
    assert.equal((await currentPlayer()).corner, "bl");
    assert.ok(moved.x < 100 && moved.y > 450, JSON.stringify({ start, moved }));
    // Verify that it actually snapped to the reserved edge. A temporary
    // drag transform alone could also satisfy the position above.
    const settled = await movingPicture(reader, true);
    assert.ok(
      Math.abs(settled.x - 60) < 2 && settled.y > 450,
      JSON.stringify(settled),
    );
    await hover(reader);
    await railButton(reader, "Encaixar");
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left > 270,
    );
    progress("Flutuar, ampliar, arrastar para outro canto e encaixar.");
    await railButton(reader, "Mover barra para a direita");
    await until(reader, () => {
      const r = document.querySelector("h1").getBoundingClientRect();
      return r.left === 0 && r.right < innerWidth - 270;
    });
    const right = await movingPicture(reader);
    assert.ok(right.x >= (await reader.locator("h1").boundingBox()).width - 1);
    await railButton(reader, "Mover barra para a esquerda");
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left > 270,
    );
    await railButton(reader, "Ocultar barra do Orla");
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left === 0,
    );
    await railButton(reader, "Mostrar barra do Orla");
    await movingPicture(reader);
    progress("Troca da barra de lado, ocultação e retomada da imagem.");
    // Use the offline tools here. The star now opens a live web app on Windows.
    await railButton(reader, "Configurações da barra");
    const frame = await untilFrame(reader);
    const surface = await frame.frameElement();
    const tool = (name) => frame.getByRole("button", { name, exact: true });
    await tool("Ferramentas do Muse").click();
    await frame.locator(".muse-panel").waitFor({ timeout: 5000 });
    const beside = "Lado a lado · Mudar para sobreposição";
    const overlay = "Sobreposição · Mudar para lado a lado";
    await tool(beside).waitFor({ timeout: 5000 });
    const above = await movingPicture(reader);
    const box = await surface.boundingBox();
    assert.ok(box.y >= above.y + above.h - 1);
    assert.equal(box.x, 46);
    assert.ok(
      box.x + box.width <= (await reader.locator("h1").boundingBox()).x + 1,
    );
    await tool("Abrir à esquerda dos ícones").click();
    await tool("Abrir à direita dos ícones").waitFor();
    // The app and its parent receive separate refreshes. The page inset
    // stays the same when only the order of the icons and app changes.
    await until(
      reader,
      (node) => node.getBoundingClientRect().left === 0,
      surface,
      { timeout: 5000 },
    );
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left > 270,
    );
    assert.equal((await surface.boundingBox()).x, 0);
    assert.ok((await railButton(reader, "Muse", false)).x >= box.width - 1);
    await tool("Abrir à direita dos ícones").click();
    await tool(beside).click();
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left === 46,
    );
    await tool(overlay).click();
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left > 270,
    );
    await hooks.muse?.(reader);
    await tool("Fechar o Muse").click();
    await movingPicture(reader);
    assert.deepEqual(await inventory(), before);
    progress(
      "Vídeo acima do Muse, lados independentes e sobreposição opcional.",
    );
    await hover(reader);
    await hooks.app?.({ home, reader, untilFrame, movingPicture });
    await home.bringToFront();
    await movingPicture(home);
    await hooks.sakura?.(home);
    await reader.bringToFront();
    await movingPicture(reader);
    await hover(reader);
    await railButton(reader, "Configurações do player");
    await railButton(reader, "Capítulos");
    await until(
      home,
      async () =>
        !!(await chrome.storage.local.get("prefs")).prefs?.player?.chapters,
    );
    const prefs = await home.evaluate(
      async () => (await chrome.storage.local.get("prefs")).prefs.player,
    );
    assert.deepEqual(prefs, { minimal: true, tabs: false, chapters: true });
    await railButton(reader, "Fechar configurações");
    await railButton(reader, "O pôr do sol", false);
    await hover(reader);
    await railButton(reader, "Pausar");
    await until(clip, () => document.querySelector("video").paused);
    await railButton(reader, "O pôr do sol");
    await until(
      clip,
      () => Math.abs(document.querySelector("video").currentTime - 1) < 0.08,
      null,
      { timeout: 3200 },
    );
    await hover(reader);
    await railButton(reader, "Reproduzir");
    await until(clip, () => !document.querySelector("video").paused);
    await hover(reader);
    await railButton(reader, "Configurações do player");
    await railButton(reader, "Abas");
    await until(
      home,
      async () => (await chrome.storage.local.get("prefs")).prefs?.player?.tabs,
    );
    await railButton(reader, "Fechar configurações");
    await railButton(reader, "Vídeo da viagem", false);
    await railButton(reader, "O trem das seis", false);
    progress(
      "Capítulos sob demanda, salto para o marcador e lista opcional de abas.",
    );
    await home.bringToFront();
    await movingPicture(home);
    await railButton(home, "Capítulos");
    await railButton(home, "A estação", false);
    await hover(home);
    await railButton(home, "Fechar e pausar");
    await until(clip, () => document.querySelector("video").paused);
    await stopped();
    await until(
      clip,
      () => document.querySelector("video").textTracks[0].mode === "disabled",
    );
    await reader.bringToFront();
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left === 46,
    );
    assert.equal(
      await reader.getByLabel("Notas").inputValue(),
      "Página preservada",
    );
    assert.deepEqual(await inventory(), before);
    progress(
      "Preferências, troca para Sakura, fechar e pausar, rascunho preservado.",
    );
    await clip.bringToFront();
    await send(clip);
    await visible(reader);
    await movingPicture(reader);
    await hover(reader);
    await railButton(reader, "Voltar à aba do vídeo");
    await visible(clip);
    await stopped();
    assert.equal(await clip.locator("video").evaluate((v) => v.paused), false);
    await clip.evaluate(async () => {
      const video = document.querySelector("video");
      video.pause();
      video.removeAttribute("src");
      video.loop = false;
      const policy = trustedTypes.createPolicy("orla-test-live", {
        createScriptURL: () => "/live.js",
      });
      const worker = new Worker(policy.createScriptURL(""));
      const bytes = await window.localClip.arrayBuffer();
      worker.onmessage = ({ data }) => {
        video.srcObject = data;
        void video.play();
      };
      worker.postMessage(bytes, [bytes]);
    });
    await until(clip, () => {
      const video = document.querySelector("video");
      return (
        video.srcObject instanceof MediaSourceHandle &&
        video.duration === Infinity &&
        video.currentTime > 0
      );
    });
    await send(clip);
    await visible(reader);
    assert.equal((await movingPicture(reader)).clock, "Ao vivo");
    await home.bringToFront();
    assert.equal((await movingPicture(home)).clock, "Ao vivo");
    await reader.bringToFront();
    assert.equal((await movingPicture(reader)).clock, "Ao vivo");
    assert.deepEqual(await inventory(), before);
    progress(
      "Live via MediaSourceHandle em movimento na outra aba, sem abrir janelas.",
    );
    // Switching an already selected element to a MediaStream must not
    // expose a camera, call or shared screen. Simulate it with a canvas.
    const useStream = async () => {
      const canvas = document.createElement("canvas");
      const video = document.querySelector("video");
      video.srcObject = canvas.captureStream(12);
      canvas.getContext("2d").fillRect(0, 0, 150, 100);
      await video.play();
    };
    await clip.evaluate(useStream);
    await railButton(reader, "Ir ao vídeo", false);
    await clip.reload();
    await stopped();
    await until(
      reader,
      () => document.querySelector("h1").getBoundingClientRect().left === 46,
    );
    assert.deepEqual(await inventory(), before);
    progress(
      "Troca para MediaStream interrompe a imagem e recarregar libera a coluna.",
    );
    await clip.bringToFront();
    await clip.evaluate(useStream);
    await clip.locator("#layer").click({ button: "right" });
    await railButton(clip, "Enviar para o Orla Player", false);
    await clip.keyboard.press("ArrowDown");
    await clip.keyboard.press("ArrowUp");
    await clip.keyboard.press("Enter");
    await railButton(clip, "Usar Dividir páginas", false);
    assert.equal(await currentPlayer(), undefined);
    assert.deepEqual(await inventory(), before);
    await railButton(clip, "Usar Dividir páginas");
    const picker = await untilFrame(clip);
    await picker
      .getByTitle("Dividir com a aba ativa · O trem das seis")
      .waitFor({ timeout: 5000 });
    await picker
      .getByRole("button", { name: "Recolher painel", exact: true })
      .click();
    assert.equal(await currentPlayer(), undefined);
    assert.deepEqual(await inventory(), before);
    progress(
      "MediaStream continua bloqueado, com opção de dividir e sem sessão.",
    );
    assert.deepEqual(errors, []);
    progress(
      "Orla Player · envio local, imagem, controles, modo e encerramento",
    );
  }
  await exercise();
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const { ctx, page: home } = await browser({
    args: ["--host-resolver-rules=MAP * ~NOTFOUND", "--window-size=1380,840"],
  });
  try {
    await exercisePlayer(ctx, home);
  } finally {
    await ctx.close();
  }
}
