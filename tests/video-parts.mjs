// The watch page below is a local fixture. DNS is disabled in the test
// browser. The actual site, accounts and real Downloads directory are unused.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { browser, origin } from "./browser.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";
const ff = process.env.ORLA_FFMPEG;
const probe = process.env.ORLA_FFPROBE;
if (!ff || !probe) {
  console.log(
    "Configurar ORLA_FFMPEG e ORLA_FFPROBE para testar a combinação de faixas.",
  );
  process.exit(0);
}
const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-fonte-local-"));
const profile = path.join(root, "temp");
const dir = path.join(root, "files");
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
function run(tool, args) {
  const r = spawnSync(tool, ["-v", "error", ...args], {
    cwd: root,
    windowsHide: true,
    encoding: "utf8",
    timeout: 30000,
    maxBuffer: 1024 * 1024 * 6,
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
}
const mp4 = ["-movflags", "frag_keyframe+empty_moov+default_base_moof"];
const webm = ["-cluster_time_limit", "990", "-live", "1"];
const picture = "testsrc2=size=320x180:rate=12:duration=4";
const audio = "anoisesrc=color=pink:amplitude=0.003:r=48000:d=4:seed=12";
function video(file, codec, options, container = mp4) {
  run(ff, [
    "-nostdin",
    "-n",
    "-f",
    "lavfi",
    "-i",
    picture,
    "-pix_fmt",
    "yuv420p",
    "-g",
    "12",
    "-c:v",
    codec,
    "-threads",
    "2",
    ...options,
    ...container,
    file,
  ]);
}
function audioTrack(file, codec, container) {
  run(ff, [
    "-nostdin",
    "-n",
    "-f",
    "lavfi",
    "-i",
    audio,
    "-c:a",
    codec,
    ...container,
    file,
  ]);
}
const packets = (file, kind) =>
  JSON.parse(
    run(probe, [
      "-of",
      "json",
      "-select_streams",
      kind,
      "-show_entries",
      "packet=data_hash,pts_time,duration_time",
      "-show_data_hash",
      "sha256",
      file,
    ]),
  ).packets;
const verify = (file, video, audio) => {
  const result = JSON.parse(
    run(probe, [
      "-of",
      "json",
      "-show_entries",
      "stream=codec_name,codec_type,start_time:format=duration",
      file,
    ]),
  );
  assert.equal(result.streams.length, 2);
  const seconds = Number(result.format.duration);
  assert.ok(Math.abs(seconds - 4) < 0.22, "Duração do arquivo " + seconds);
  for (const [track, type] of [
    [video, "v"],
    [audio, "a"],
  ]) {
    const original = packets(track, type),
      saved = packets(file, type);
    assert.ok(original.length > 40 && original.every((p) => p.data_hash));
    assert.equal(saved.length, original.length, type + " contagem de amostras");
    assert.ok(
      original.every((p, i) => p.data_hash === saved[i].data_hash),
      "Cópia intacta de todos os pacotes " + type,
    );
    const delta = original.map(
      (p, i) => Number(saved[i].pts_time) - Number(p.pts_time),
    );
    assert.ok(
      Math.max(...delta) - Math.min(...delta) < 0.005,
      "Desvio temporal " + type,
    );
    assert.ok(
      Math.abs(delta[0]) < 0.05,
      "Início de " + type + " fora de sincronia",
    );
  }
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
    "OK",
    path.basename(file),
    result.streams.map((s) => s.codec_name).join(" + "),
    seconds + "s",
    "pacotes de vídeo e áudio idênticos, duração e sincronização preservadas",
  );
};
const pageURL = "https://www.youtube.com/watch?v=orlaLocal01";
const fixture =
  "<!doctype html><meta charset=utf-8><title>Vídeo local de teste · Orla</title><style>body{background:#0e0b16;color:#f5ebff;font-family:system-ui;display:grid;justify-content:center;margin:0;padding:6vh 4vw}#movie_player{position:relative;background:#151220;width:min(74vw,820px);aspect-ratio:16/9;border-radius:18px;overflow:hidden}video{width:100%;height:100%;display:block}h1{font-weight:610;font-size:24px}p{color:#d6bfdc;font-size:14px}</style><div id=movie_player><video class=html5-main-video controlslist=nodownload playsinline muted></video></div><h1>Teste local de áudio e vídeo</h1><p>Faixas separadas · Sem conexão externa</p>";
let ctx, home, p, cdp;
const start = async (
  videoFile,
  videoType,
  audioFile = "audio.webm",
  audioType = 'audio/webm; codecs="opus"',
  opt = {},
) => {
  if (!opt.reloaded) await p.goto(pageURL, { waitUntil: "load" });
  await p.waitForFunction(() => !!URL.createObjectURL.__orlaMedia, null, {
    timeout: 5500,
  });
  await p.evaluate(
    async ({ visual, videoType, audio, audioType, partial, live }) => {
      const v = document.querySelector("video");
      const signal = (t, n) =>
        new Promise((ok, fail) => {
          t.addEventListener(n, ok, { once: true });
          t.addEventListener(
            "error",
            () =>
              fail(
                Error(
                  "Erro de reprodução " +
                    (t.testType || n) +
                    " " +
                    (v.error?.message || ""),
                ),
              ),
            { once: true },
          );
        });
      const mse = new MediaSource();
      const opened = signal(mse, "sourceopen");
      v.src = URL.createObjectURL(mse);
      await opened;
      const read = (file, type) => {
        const b = mse.addSourceBuffer(type);
        b.testType = type;
        const a = Uint8Array.from(atob(file), (c) => c.charCodeAt(0));
        const indices = [0];
        for (let i = 4; i < a.length - 4; i++) {
          if (
            type.includes("mp4") &&
            a[i] === 109 &&
            a[i + 1] === 111 &&
            a[i + 2] === 111 &&
            a[i + 3] === 102
          )
            indices.push(i - 4);
          if (
            type.includes("webm") &&
            a[i] === 0x1f &&
            a[i + 1] === 0x43 &&
            a[i + 2] === 0xb6 &&
            a[i + 3] === 0x75
          )
            indices.push(i);
        }
        indices.push(a.length);
        const pieces = indices
          .slice(1)
          .map((end, i) => a.slice(indices[i], end));
        if (pieces.length < 3) throw Error("Faltam partes no teste");
        return async (n = Infinity) => {
          for (let i = 0; i < n && pieces.length; i++) {
            const done = signal(b, "updateend");
            b.appendBuffer(pieces.shift());
            await done;
          }
        };
      };
      const pic = read(visual, videoType),
        snd = read(audio, audioType);
      mse.duration = live ? Infinity : 4.1;
      await Promise.all([pic(2), snd(2)]);
      window.finishVideo = async () => {
        await Promise.all([pic(), snd()]);
        mse.endOfStream();
      };
      if (!partial) await window.finishVideo();
      await v.play();
      v.pause();
    },
    {
      visual: fs.readFileSync(path.join(root, videoFile)).toString("base64"),
      videoType,
      audio: fs.readFileSync(path.join(root, audioFile)).toString("base64"),
      audioType,
      ...opt,
    },
  );
  await p.waitForFunction(() => document.querySelector("video").videoWidth > 0);
};
const save = async () => {
  await p.locator("video").click({ button: "right" });
  await railButton(p, "Baixar vídeo");
};
const received = async (n, label, visual, sound) => {
  await until(
    home,
    async (n) =>
      (await chrome.downloads.search({ state: "complete" })).length >= n,
    n,
    { timeout: 6000 },
  );
  const item = await home.evaluate(
    async () =>
      (
        await chrome.downloads.search({
          state: "complete",
          orderBy: ["-startTime"],
        })
      )[0],
  );
  assert.equal(path.dirname(item.filename), dir);
  assert.ok(fs.existsSync(item.filename));
  assert.match(item.filename, /\.(mp4|webm)$/);
  assert.equal(ctx.pages().length, 2);
  console.log(label);
  verify(item.filename, visual, sound);
};
const diagnostics = async () => {
  if (!cdp) return;
  const messages = (await cdp.send("Accessibility.getFullAXTree")).nodes
    .map((n) => n.name?.value)
    .filter((x) => typeof x === "string" && x.length > 15 && x.length < 240);
  console.log(messages.slice(-9));
  console.log(
    await p.evaluate(() => {
      const v = document.querySelector("video");
      return {
        duration: v?.duration,
        buf: v?.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0,
        parts: window.parts,
      };
    }),
  );
};
try {
  video("movie.mp4", "libx264", [
    "-preset",
    "veryfast",
    "-bf",
    "0",
    "-sc_threshold",
    "0",
  ]);
  video(
    "av01.mp4",
    "libaom-av1",
    ["-cpu-used", "8", "-crf", "42"],
    ["-movflags", "frag_keyframe+delay_moov+default_base_moof"],
  );
  video(
    "vp9.webm",
    "libvpx-vp9",
    ["-deadline", "realtime", "-cpu-used", "8"],
    webm,
  );
  audioTrack("audio.webm", "libopus", webm);
  audioTrack("aac.mp4", "aac", ["-frag_duration", "1000000", ...mp4]);
  ({ ctx, page: home } = await browser({
    root: profile,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"],
  }));
  ctx.setDefaultTimeout(9000);
  await home.waitForURL(origin + "index.html");
  const hcdp = await ctx.newCDPSession(home);
  await hcdp.send("Browser.setDownloadBehavior", { behavior: "default" });
  await ctx.route(/^https?:/, (r) =>
    r.request().url() === pageURL
      ? r.fulfill({
          status: 200,
          contentType: "text/html; charset=utf-8",
          headers: {
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; media-src blob:; connect-src 'none'; require-trusted-types-for 'script'",
          },
          body: fixture,
        })
      : r.abort(),
  );
  p = await ctx.newPage();
  cdp = await ctx.newCDPSession(p);
  await cdp.send("Media.enable");
  cdp.on("Media.playerErrorsRaised", (e) =>
    console.log(JSON.stringify(e.errors).slice(0, 480)),
  );
  cdp.on("Media.playerMessagesLogged", (e) =>
    e.messages
      .filter((m) => ["error", "warning"].includes(m.level))
      .forEach((m) => console.log(m.message.slice(0, 150))),
  );
  await p.addInitScript(() => {
    window.parts = [];
    document.addEventListener(
      "orla-video-buffer-v1",
      (e) =>
        queueMicrotask(() =>
          window.parts.push([e.detail.type, e.detail.size, e.defaultPrevented]),
        ),
      true,
    );
  });
  const h264 = 'video/mp4; codecs="avc1.64000c"',
    aac = 'audio/mp4; codecs="mp4a.40.2"';
  await start("movie.mp4", h264, "aac.mp4", aac);
  await save();
  await received(1, "MP4 + MP4", "movie.mp4", "aac.mp4");
  await start("av01.mp4", 'video/mp4; codecs="av01.0.00M.08"');
  await save();
  await received(2, "MP4 + WebM", "av01.mp4", "audio.webm");
  await start("vp9.webm", 'video/webm; codecs="vp9"', "audio.webm", undefined, {
    partial: true,
  });
  await save();
  await railButton(p, "Cancelar download", false);
  if (process.env.ORLA_PARTS_SHOT)
    await p.screenshot({ path: process.env.ORLA_PARTS_SHOT });
  await p.evaluate(() => window.finishVideo());
  await received(
    3,
    "WebM + WebM, término após o clique",
    "vp9.webm",
    "audio.webm",
  );
  await start("movie.mp4", h264, "audio.webm", undefined, { partial: true });
  await save();
  await railButton(p, "Cancelar download");
  await p.evaluate(() => window.finishVideo());
  await p.waitForTimeout(450);
  assert.equal(fs.readdirSync(dir).length, 3);
  console.log("OK cancelou antes de terminar, sem arquivo incompleto");
  await save();
  await received(
    4,
    "Nova tentativa após cancelamento",
    "movie.mp4",
    "audio.webm",
  );
  await start("movie.mp4", h264, "audio.webm", undefined, { partial: true });
  await save();
  await railButton(p, "Cancelar download", false);
  await p.evaluate(() => {
    history.pushState({}, "", "/watch?v=orlaLocal02");
    document.dispatchEvent(new Event("yt-navigate-finish"));
  });
  await p.waitForTimeout(600);
  await p.evaluate(() => window.finishVideo());
  await p.waitForTimeout(500);
  assert.equal(fs.readdirSync(dir).length, 4);
  console.log("OK troca de vídeo interrompeu a operação");
  await start("movie.mp4", h264, "aac.mp4", aac);
  await p.evaluate(() => {
    history.replaceState({}, "", "/watch?v=orlaLocal02");
    document.dispatchEvent(new Event("yt-navigate-finish"));
    history.replaceState({}, "", "/watch?v=orlaLocal01");
  });
  await save();
  await railButton(p, "Recarregar e baixar", false);
  const next = p.waitForEvent("framenavigated", (f) => f === p.mainFrame());
  await railButton(p, "Recarregar e baixar");
  await next;
  await p.waitForLoadState("load");
  await start("movie.mp4", h264, "aac.mp4", aac, { reloaded: true });
  await received(5, "Recarregar e baixar na mesma aba", "movie.mp4", "aac.mp4");
  await p.reload();
  await start("movie.mp4", h264, "aac.mp4", aac, { reloaded: true });
  await p.waitForTimeout(650);
  assert.equal(fs.readdirSync(dir).length, 5);
  console.log("OK o pedido não se repete na próxima abertura");
  await p.evaluate(() =>
    document.querySelector("#movie_player").classList.add("ad-showing"),
  );
  await save();
  await railButton(p, "Fechar", false);
  await p.keyboard.press("Escape");
  await start("movie.mp4", h264, "aac.mp4", aac, { partial: true, live: true });
  await save();
  await railButton(p, "Fechar", false);
  await p.keyboard.press("Escape");
  assert.equal(fs.readdirSync(dir).length, 5);
  console.log("OK nenhum arquivo durante anúncio ou transmissão em andamento");
  if (process.env.ORLA_TEST_LARGE === "1") {
    video("grande.mp4", "libx264", [
      "-preset",
      "ultrafast",
      "-bf",
      "0",
      "-sc_threshold",
      "0",
      "-b:v",
      "42M",
      "-minrate",
      "42M",
      "-maxrate",
      "42M",
      "-bufsize",
      "42M",
      "-x264-params",
      "nal-hrd=cbr:force-cfr=1",
    ]);
    assert.ok(
      fs.statSync(path.join(root, "grande.mp4")).size > 16 * 1024 * 1024,
    );
    await start("grande.mp4", h264, "aac.mp4", aac, { partial: true });
    await save();
    await railButton(p, "Cancelar download", false);
    await p.evaluate(() => window.finishVideo());
    await received(
      6,
      "Vídeo superior à reserva inicial de 16 MiB",
      "grande.mp4",
      "aac.mp4",
    );
  }
} catch (error) {
  await diagnostics().catch(() => {});
  throw error;
} finally {
  await ctx?.close().catch(() => {});
  const actual = fs.realpathSync(root);
  if (
    path.dirname(actual) === fs.realpathSync(os.tmpdir()) &&
    path.basename(actual).startsWith("orla-fonte-local-")
  )
    fs.rmSync(actual, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    });
}
