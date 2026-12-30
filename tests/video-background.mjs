// Repeatable, completely offline YouTube-shaped fixture. All inputs, including
// the media stream, are generated locally. The user's profile is never used.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { CompositeBuffer, UmpWriter } from "googlevideo/ump";
import {
  FormatInitializationMetadata,
  MediaHeader,
  UMPPartId,
} from "googlevideo/protos";
import { browser, origin } from "./browser.mjs";
import { railButton } from "./pane-controls.mjs";
const ff = process.env.ORLA_FFMPEG,
  probe = process.env.ORLA_FFPROBE;
if (!ff || !probe) {
  console.log(
    "Configure ORLA_FFMPEG e ORLA_FFPROBE para o teste local da fila.",
  );
  process.exit(0);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-queue-"));
const profile = path.join(root, "profile"),
  dir = path.join(root, "files");
const id = "orlaLocal01",
  pageURL = "https://www.youtube.com/watch?v=" + id;
const mediaURL = "https://fixture.googlevideo.com/videoplayback?id=test";
const formats = [
  {
    itag: 134,
    mimeType: 'video/mp4; codecs="avc1.42c00c"',
    width: 320,
    height: 180,
    qualityLabel: "180p",
  },
  {
    itag: 140,
    mimeType: 'audio/mp4; codecs="mp4a.40.2"',
    audioQuality: "AUDIO_QUALITY_MEDIUM",
    audioChannels: 2,
  },
].map((f) => ({
  ...f,
  bitrate: 100000,
  lastModified: "1",
  approxDurationMs: "4000",
}));
const run = (exe, args) =>
  execFileSync(exe, ["-v", "error", ...args], {
    cwd: root,
    timeout: 20000,
    windowsHide: true,
  });
const local = (name) => fs.readFileSync(path.join(root, name));
function prepare() {
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(profile, "Default"), { recursive: true });
  fs.writeFileSync(
    path.join(profile, "Default", "Preferences"),
    JSON.stringify({
      download: {
        default_directory: dir,
        prompt_for_download: false,
        directory_upgrade: true,
      },
      savefile: { default_directory: dir },
    }),
  );
  const mux = ["-movflags", "frag_keyframe+empty_moov+default_base_moof"];
  run(ff, [
    "-nostdin",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=12:duration=4",
    "-c:v",
    "libx264",
    "-threads",
    "2",
    "-bf",
    "0",
    "-preset",
    "ultrafast",
    "-g",
    "12",
    ...mux,
    "image.mp4",
  ]);
  run(ff, [
    "-nostdin",
    "-f",
    "lavfi",
    "-i",
    "anoisesrc=color=pink:amplitude=0.001:r=48000:d=4:seed=12",
    "-c:a",
    "aac",
    "-frag_duration",
    "1000000",
    ...mux,
    "voice.mp4",
  ]);
}
function response() {
  const buf = new CompositeBuffer(),
    w = new UmpWriter(buf);
  for (const [index, f] of formats.entries()) {
    const formatId = { itag: f.itag, lastModified: "1" };
    const headerId = index + 1,
      bytes = local(index ? "voice.mp4" : "image.mp4");
    w.write(
      UMPPartId.FORMAT_INITIALIZATION_METADATA,
      FormatInitializationMetadata.encode({
        videoId: id,
        formatId,
        mimeType: f.mimeType,
        endTimeTicks: "4000",
        endTimeTimescale: "1000",
        endSegmentNum: "1",
      }).finish(),
    );
    w.write(
      UMPPartId.MEDIA_HEADER,
      MediaHeader.encode({
        formatId,
        videoId: id,
        headerId,
        itag: f.itag,
        segmentLengthBytes: String(bytes.length),
        segmentNum: 1,
        startMs: "0",
        durationMs: "4000",
        isInitializationSegment: false,
      }).finish(),
    );
    w.write(UMPPartId.MEDIA, Buffer.concat([Buffer.of(headerId), bytes]));
    w.write(UMPPartId.MEDIA_END, Buffer.of(headerId));
  }
  return Buffer.concat(buf.chunks).toString("base64");
}
let ctx, home;
async function source(item = id, large = false, cover = false) {
  const tab = await ctx.newPage();
  await tab.goto(pageURL.replace(id, item));
  await tab.evaluate(
    async ({ mediaURL, id, formats, bytes }) => {
      const v = document.querySelector("video");
      v.src = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0))], {
          type: "video/mp4",
        }),
      );
      await new Promise((resolve, reject) => {
        v.onloadedmetadata = resolve;
        v.onerror = reject;
      });
      window.ytcfg = { get: () => "2.0.0" };
      document.querySelector("#movie_player").getPlayerResponse = () => ({
        videoDetails: { videoId: id },
        playabilityStatus: { status: "OK" },
        streamingData: {
          serverAbrStreamingUrl: mediaURL,
          adaptiveFormats: formats,
        },
        playerConfig: {
          mediaCommonConfig: {
            mediaUstreamerRequestConfig: {
              videoPlaybackUstreamerConfig: "AA==",
            },
          },
        },
      });
      await (await fetch(mediaURL)).arrayBuffer();
      await new Promise((r) => setTimeout(r, 140));
      performance.clearResourceTimings();
    },
    {
      mediaURL,
      id: item,
      formats: large
        ? [
            { ...formats[0], contentLength: String(513 * 1024 ** 2) },
            formats[1],
          ]
        : formats,
      bytes: local("image.mp4").toString("base64"),
    },
  );
  assert.equal(
    await tab.locator("video").evaluate((v) => v.paused && v.currentTime === 0),
    true,
  );
  if (cover) {
    await tab.evaluate(() => {
      const v = document.querySelector("video");
      v.className = "html5-main-video";
      v.style.transform = "translateY(-100%)";
      const overlay = document.createElement("div");
      overlay.className = "ytp-cued-thumbnail-overlay";
      overlay.style.cssText =
        "position:absolute;top:8px;left:8px;width:640px;height:360px";
      const image = document.createElement("div");
      image.className = "ytp-cued-thumbnail-overlay-image";
      image.style.cssText = "width:100%;height:100%";
      overlay.append(image);
      v.parentNode.append(overlay);
    });
    await tab
      .locator(".ytp-cued-thumbnail-overlay-image")
      .click({ button: "right" });
  } else await tab.locator("video").click({ button: "right" });
  await railButton(tab, "Baixar vídeo", false);
  return tab;
}
const jobs = async () =>
  (
    await home.evaluate(() =>
      chrome.runtime.sendMessage({ cmd: "orla-video-jobs", op: "list" }),
    )
  )?.jobs;
async function poll(fn, timeout = 10000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await wait(65);
  }
  throw Error(
    "Tempo de espera na fila de teste. " + JSON.stringify(await jobs()),
  );
}
// Only in this disposable profile, replace transport with a deferred local
// response. No endpoint is contacted. The same built-in decoder, queue,
// progress UI, muxer and download manager run as in the actual preview.
async function mockMedia() {
  const worker = ctx.serviceWorkers().find((w) => w.url().startsWith(origin));
  await worker.evaluate(async () => {
    await chrome.offscreen.createDocument({
      url: "video-background.html",
      reasons: ["BLOBS"],
      justification: "Teste local com amostra sintética",
    });
  });
  const c = await ctx.newCDPSession(home);
  const target = (await c.send("Target.getTargets")).targetInfos.find(
    (x) => x.url === origin + "video-background.html",
  );
  const { sessionId } = await c.send("Target.attachToTarget", {
    targetId: target.targetId,
    flatten: false,
  });
  let n = 0;
  const evaluate = (expression) =>
    new Promise((resolve, reject) => {
      const id = ++n;
      const onEvent = (e) => {
        const data = JSON.parse(e.message);
        if (e.sessionId !== sessionId || data.id !== id) return;
        c.off("Target.receivedMessageFromTarget", onEvent);
        clearTimeout(timer);
        if (data.result?.exceptionDetails || data.error)
          reject(Error("Falha na origem temporária"));
        else resolve(data.result?.result?.value);
      };
      const timer = setTimeout(
        () => reject(Error("Sem resposta do documento de teste.")),
        4000,
      );
      c.on("Target.receivedMessageFromTarget", onEvent);
      void c
        .send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({
            id,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true },
          }),
        })
        .catch(reject);
    });
  await evaluate(
    "(" +
      function (payload) {
        self.pending = [];
        self.calls = [];
        self.fetch = async (input, opts) => {
          self.calls.push({
            url: new URL(input).hostname,
            credentials: opts.credentials,
            redirect: opts.redirect,
            referrer: opts.referrerPolicy,
            method: opts.method,
          });
          const status = await new Promise((resolve, reject) => {
            self.pending.push(resolve);
            opts.signal.addEventListener(
              "abort",
              () => reject(new DOMException("Cancelado", "AbortError")),
              { once: true },
            );
          });
          return new Response(
            Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)),
            { status, headers: { "Content-Type": "application/vnd.yt-ump" } },
          );
        };
      }.toString() +
      ')("' +
      response() +
      '")',
  );
  return evaluate;
}
async function begin(tab) {
  await railButton(tab, "Baixar vídeo");
  await railButton(tab, "Cancelar download", false, 3500);
  assert.ok(
    await tab.locator("video").evaluate((v) => v.paused && v.currentTime === 0),
  );
  assert.equal((await jobs())[0]?.phase, "loading");
  await tab.close();
  assert.deepEqual(ctx.pages(), [home]);
}
try {
  prepare();
  ({ ctx, page: home } = await browser({
    root: profile,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  }));
  await home.waitForURL(origin + "index.html");
  const c = await ctx.newCDPSession(home);
  await c.send("Browser.setDownloadBehavior", { behavior: "default" });
  await ctx.route(/^https?:/, (r) => {
    const url = r.request().url();
    if (/^https:\/\/www\.youtube\.com\/watch\?v=orlaLocal\d{2}$/.test(url))
      return r.fulfill({
        contentType: "text/html",
        body: '<!doctype html><title>Teste de fila - YouTube</title><main id="movie_player"><video muted style="width:640px;height:360px"></video></main>',
      });
    if (url === mediaURL)
      return r.fulfill({
        body: "test",
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    return r.abort();
  });
  const first = await source(id, false, true);
  const transport = await mockMedia();
  await begin(first);
  if (process.env.ORLA_TEST_WORKER_RESTART === "1") {
    // Force suspension of this disposable extension worker only. No
    // offscreen document, test UI or browser profile is restarted.
    const current = async () =>
      (await c.send("Target.getTargets")).targetInfos.find(
        (t) => t.type === "service_worker" && t.url.startsWith(origin),
      );
    const before = await current();
    assert.ok(before);
    const service = async () =>
      poll(() => ctx.serviceWorkers().find((w) => w.url().startsWith(origin)));
    await (
      await service()
    ).evaluate(() => {
      globalThis.orlaProbe = 1234;
    });
    const closed = await c.send("Target.closeTarget", {
      targetId: before.targetId,
    });
    assert.ok(closed.success);
    await wait(650);
    assert.equal((await jobs())?.[0]?.phase, "loading");
    // Chromium may reuse a target id. Test the lifetime of the actual JS
    // global across the wakeup rather than the devtools target string.
    assert.equal(
      await (await service()).evaluate(() => globalThis.orlaProbe),
      undefined,
    );
    console.log("OK fila preservada após reinício do serviço de extensão");
  }
  assert.equal(fs.readdirSync(dir).length, 0);
  assert.equal(
    await transport("document.querySelectorAll('video,audio,iframe').length"),
    0,
  );
  assert.deepEqual(await transport("self.calls"), [
    {
      url: "fixture.googlevideo.com",
      credentials: "omit",
      redirect: "error",
      referrer: "no-referrer",
      method: "POST",
    },
  ]);
  const duplicate = await source();
  await railButton(duplicate, "Baixar vídeo");
  await railButton(duplicate, "Fechar", false, 3000);
  assert.equal((await jobs()).length, 1);
  await duplicate.close();
  await transport("self.pending.shift()(200)");
  const file = await poll(async () => {
    const [download] = await home.evaluate(() =>
      chrome.downloads.search({ state: "complete" }),
    );
    return download?.filename;
  });
  assert.equal(path.resolve(file), path.resolve(dir, "Teste de fila.mp4"));
  const probeResult = JSON.parse(
    run(probe, [
      "-of",
      "json",
      "-show_entries",
      "stream=codec_name,height:format=duration",
      file,
    ]),
  );
  assert.equal(probeResult.streams[0].height, 180);
  assert.deepEqual(
    probeResult.streams.map((x) => x.codec_name),
    ["h264", "aac"],
  );
  assert.ok(Math.abs(Number(probeResult.format.duration) - 4) < 0.15);
  run(ff, [
    "-nostdin",
    "-xerror",
    "-i",
    file,
    "-map",
    "0:v",
    "-map",
    "0:a",
    "-f",
    "null",
    "-",
  ]);
  console.log(
    "OK vídeo pausado, aba fechada antes do primeiro byte, sem outro player, duplicata recusada e MP4 completo.",
  );
  await begin(await source());
  const showQueue = async () => {
    await home.bringToFront();
    const downloads = home.getByRole("button", {
      name: "Downloads",
      exact: true,
    });
    // Changing tabs can collapse the drawer. Open it from the actual rail.
    if (!(await downloads.isVisible()))
      await home
        .locator(".app-rail")
        .getByRole("button", { name: "Meu espaço", exact: true })
        .click({ timeout: 5500 });
    if (
      !(await home
        .getByRole("heading", { name: "Downloads", exact: true })
        .isVisible())
    )
      await downloads.click({ timeout: 5000 });
  };
  await showQueue();
  await home
    .getByRole("button", { name: /^Teste de fila\.mp4.*Vídeo do Orla/ })
    .first()
    .waitFor({ timeout: 4500 });
  assert.equal(home.url(), origin + "index.html");
  assert.deepEqual(ctx.pages(), [home]);
  await home
    .getByRole("button", { name: "Cancelar download", exact: true })
    .click({ timeout: 4300 });
  await poll(async () => !(await jobs()).length);
  assert.deepEqual(fs.readdirSync(dir), ["Teste de fila.mp4"]);
  console.log(
    "OK Meu espaço → Downloads na nova aba, arquivo anterior listado e cancelamento do novo pedido após fechar a origem.",
  );
  await transport("self.pending.shift()");
  await begin(await source());
  await transport("self.pending.shift()(403)");
  await poll(async () => (await jobs())?.[0]?.phase === "failed");
  assert.equal(await transport("self.calls.length"), 3);
  assert.deepEqual(fs.readdirSync(dir), ["Teste de fila.mp4"]);
  await showQueue();
  await home
    .getByRole("button", { name: "Dispensar aviso" })
    .click({ timeout: 4300 });
  await poll(async () => !(await jobs()).length);
  if (process.env.ORLA_TEST_QUEUE === "1") {
    // Hold all responses. A large first transfer reserves both slots, then
    // releasing it must start exactly the first two smaller ones in order.
    for (let i = 1; i <= 8; ++i)
      await begin(await source("orlaLocal0" + i, i === 1));
    const queued = await jobs();
    assert.deepEqual(
      queued.map((j) => j.phase),
      ["loading", ...Array(7).fill("waiting")],
    );
    assert.equal(await transport("self.calls.length"), 4);
    const ninth = await source("orlaLocal09");
    await railButton(ninth, "Baixar vídeo");
    await railButton(ninth, "Fechar", false, 3500);
    await ninth.close();
    assert.equal((await jobs()).length, 8);
    const cancel = async ({ key }) => {
      await home.evaluate(
        (key) =>
          chrome.runtime.sendMessage({
            cmd: "orla-video-jobs",
            op: "cancel",
            key,
          }),
        key,
      );
      await poll(async () => !(await jobs()).some((j) => j.key === key));
    };
    await cancel(queued[0]);
    await poll(async () => (await transport("self.calls.length")) === 6);
    const active = await jobs();
    assert.deepEqual(
      active.map((j) => j.phase),
      ["loading", "loading", ...Array(5).fill("waiting")],
    );
    assert.deepEqual(
      active.map((j) => j.key),
      queued.slice(1).map((j) => j.key),
    );
    for (const entry of active.reverse()) await cancel(entry);
    assert.equal(await transport("self.calls.length"), 6);
    assert.deepEqual(fs.readdirSync(dir), ["Teste de fila.mp4"]);
    console.log(
      "OK oito pedidos com as abas fechadas, limite da fila, arquivo grande isolado, dois pequenos em paralelo e cancelamento sem arquivo parcial.",
    );
  }
  await poll(
    () =>
      home.evaluate(
        async () =>
          !(
            await chrome.runtime.getContexts({
              contextTypes: ["OFFSCREEN_DOCUMENT"],
            })
          ).length,
      ),
    11000,
  );
  console.log(
    "OK resposta negada encerra sem outra tentativa ou arquivo. Documento auxiliar liberado.",
  );
} finally {
  await ctx?.close().catch(() => {});
  const dir = fs.realpathSync(root);
  assert.equal(path.dirname(dir), fs.realpathSync(os.tmpdir()));
  assert.ok(path.basename(dir).startsWith("orla-queue-"));
  fs.rmSync(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}
