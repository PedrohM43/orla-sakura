// Only our own silent, locally generated clip. Give this disposable profile
// a private download directory and never use the user's real Downloads.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { browser, origin } from "./browser.mjs";
import { railButton } from "./pane-controls.mjs";
import { until } from "./until.mjs";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "orla-download-test-"));
const profile = path.join(root, "profile");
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

let clip = Buffer.alloc(0);
const samples = new Map();
// Optional extra coverage using a local encoder. Orla has no dependency
// on it. Generate a silent test pattern in an isolated temporary folder.
function makeMedia() {
  if (!process.env.ORLA_FFMPEG) return;
  const ff = (args) => {
    const result = spawnSync(
      process.env.ORLA_FFMPEG,
      ["-v", "error", "-nostdin", "-n", ...args],
      { cwd: root, windowsHide: true },
    );
    assert.equal(result.status, 0, String(result.stderr));
  };
  ff([
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=320x180:rate=15:duration=4",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=44100:cl=stereo:d=4",
    "-t",
    "4",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-threads",
    "2",
    "-pix_fmt",
    "yuv420p",
    "-g",
    "15",
    "-sc_threshold",
    "0",
    "-c:a",
    "aac",
    "-movflags",
    "+faststart",
    "demo.mp4",
  ]);
  const hls = [
    "-i",
    "demo.mp4",
    "-c",
    "copy",
    "-hls_time",
    "1",
    "-hls_playlist_type",
    "vod",
  ];
  ff([
    ...hls,
    "-hls_segment_type",
    "fmp4",
    "-hls_fmp4_init_filename",
    "inicio.mp4",
    "-hls_segment_filename",
    "parte-%d.m4s",
    "partes.m3u8",
  ]);
  ff([...hls, "-hls_flags", "single_file", "faixas.m3u8"]);
  ff([
    "-i",
    "demo.mp4",
    "-vf",
    "scale=640:360",
    "-c:v",
    "libx264",
    "-threads",
    "2",
    "-preset",
    "ultrafast",
    "-bf",
    "0",
    "-g",
    "15",
    "-c:a",
    "copy",
    "alta.mp4",
  ]);
  for (const [name, source, kind] of [
    ["baixo", "demo.mp4", "v"],
    ["alto", "alta.mp4", "v"],
    ["som", "demo.mp4", "a"],
  ]) {
    ff([
      "-i",
      source,
      "-map",
      "0:" + kind + ":0",
      "-c",
      "copy",
      "-f",
      "hls",
      "-hls_time",
      "1",
      "-hls_playlist_type",
      "vod",
      "-hls_segment_type",
      "fmp4",
      "-hls_fmp4_init_filename",
      name + ".mp4",
      "-hls_segment_filename",
      name + "-%d.m4s",
      name + ".m3u8",
    ]);
  }
  ff([
    "-i",
    "demo.mp4",
    "-i",
    "alta.mp4",
    "-map",
    "0:v:0",
    "-map",
    "1:v:0",
    "-map",
    "0:a:0",
    "-c",
    "copy",
    "-f",
    "dash",
    "-seg_duration",
    "1",
    "-use_template",
    "1",
    "-use_timeline",
    "1",
    "-adaptation_sets",
    "id=0,streams=v id=1,streams=a",
    "filme.mpd",
  ]);
  for (const file of fs.readdirSync(root)) {
    if (/\.(mp4|m4s|m3u8|ts|mpd)$/.test(file))
      samples.set("/" + file, fs.readFileSync(path.join(root, file)));
  }
  samples.set(
    "/trilhas.m3u8",
    Buffer.from(
      [
        "#EXTM3U",
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="som",DEFAULT=YES,URI="som.m3u8"',
        '#EXT-X-STREAM-INF:BANDWIDTH=202000,RESOLUTION=320x180,AUDIO="som"',
        "baixo.m3u8",
        '#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=640x360,AUDIO="som"',
        "alto.m3u8",
        "",
      ].join("\n"),
    ),
  );
  const dash = samples.get("/filme.mpd").toString();
  samples.set(
    "/protegido.mpd",
    Buffer.from(
      dash.replace(
        "</Representation>",
        "<ContentProtection/></Representation>",
      ),
    ),
  );
  samples.set(
    "/live.mpd",
    Buffer.from(dash.replace('type="static"', 'type="dynamic"')),
  );
  samples.set(
    "/terceiros.mpd",
    Buffer.from(
      dash.replaceAll(
        'initialization="',
        'initialization="https://outro.test/',
      ),
    ),
  );
  samples.set(
    "/extenso.mpd",
    Buffer.from(dash.replace(/ r="\d+"/g, ' r="999999999"')),
  );
  for (const file of ["protegido", "live", "terceiros", "extenso"])
    assert.notEqual(samples.get("/" + file + ".mpd").toString(), dash, file);
  samples.set(
    "/variantes.m3u8",
    Buffer.from(
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=120000\nnao.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=600000\npartes.m3u8\n",
    ),
  );
  samples.set(
    "/cancelar.m3u8",
    Buffer.from("#EXTM3U\n#EXTINF:1,\nlento.ts\n#EXT-X-ENDLIST\n"),
  );
  samples.set("/lento.ts", samples.get("/faixas.ts"));
}
const view = `<!doctype html><meta charset=utf-8><title>Um dia na serra</title>
<style>body{background:#100e1a; color:#ece3ff;font:16px system-ui;display:grid;justify-items:center;padding-top:3vh}section{position:relative;width:min(86vw,840px);aspect-ratio:16/9}video{width:100%;height:100%;border-radius:16px}#layer{position:absolute;inset:0}h1{font-weight:500;letter-spacing:-1px;margin:10px auto 26px}</style>
<h1>Um dia na serra</h1>
<section><video muted loop playsinline></video><div id=layer></div></section>`;
let hits = [];
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const file = url.pathname;
  if (file === "/") {
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; media-src 'self' http://localhost:* blob: data:; connect-src 'self' blob:; frame-src 'self'; require-trusted-types-for 'script'",
    });
    return res.end(view);
  }
  if (file === "/favicon.ico") return res.writeHead(204).end();
  hits.push([file, req.headers["sec-fetch-dest"]]);
  if (file === "/redirecionar.webm")
    return res.writeHead(302, { Location: "/destino.webm" }).end();
  if (samples.has(file)) {
    const data = samples.get(file);
    const header = {
      "Content-Type": file.endsWith(".m3u8")
        ? "application/vnd.apple.mpegurl"
        : file.endsWith(".mpd")
          ? "application/dash+xml"
          : file.endsWith(".ts")
            ? "video/mp2t"
            : "video/mp4",
      "Cache-Control": "no-store",
    };
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
    if (range) {
      const [, a, b] = range;
      res.writeHead(206, {
        ...header,
        "Content-Range": "bytes " + a + "-" + b + "/" + data.length,
        "Content-Length": Number(b) - Number(a) + 1,
      });
      return res.end(data.subarray(Number(a), Number(b) + 1));
    }
    res.writeHead(200, { ...header, "Content-Length": data.length });
    if (file === "/lento.ts") return setTimeout(() => res.end(data), 2000);
    return res.end(data);
  }
  if (file === "/expired.mp4")
    return res
      .writeHead(200, { "Content-Type": "text/html" })
      .end("<title>Login</title>");
  if (file === "/list.m3u8")
    return res
      .writeHead(200, { "Content-Type": "application/vnd.apple.mpegurl" })
      .end("#EXTM3U");
  if (file === "/stream" || file.endsWith(".webm")) {
    res.writeHead(200, {
      "Content-Type": "video/webm",
      "Content-Length": clip.length,
      "Cache-Control": "no-store",
    });
    return res.end(clip);
  }
  res.writeHead(404).end();
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port + "/";
let ctx, home, p;
const run = async () => {
  makeMedia();
  ({ ctx, page: home } = await browser({
    root: profile,
    args: [
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1",
    ],
  }));
  ctx.setDefaultTimeout(11000);
  await home.waitForURL(origin + "index.html");
  const cdp = await ctx.newCDPSession(home);
  await cdp.send("Browser.setDownloadBehavior", { behavior: "default" });
  p = await ctx.newPage();
  await p.goto(base);
  await p.bringToFront();
  await p.waitForFunction(() => !document.hidden);
  const raw = await p.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 360;
    const g = canvas.getContext("2d");
    const stream = canvas.captureStream(18);
    const chunks = [];
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8",
    });
    const done = new Promise((resolve, reject) => {
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = resolve;
      recorder.onerror = reject;
    });
    // A cold encoder may deliver its first frame after the original 19
    // draws. Keep painting until it emits a chunk, with a finite deadline.
    const track = stream.getVideoTracks()[0];
    recorder.start(250);
    const deadline = performance.now() + 6500;
    for (
      let i = 0;
      i < 19 ||
      (!chunks.some((c) => c.size > 500) && performance.now() < deadline);
      i++
    ) {
      const sky = g.createLinearGradient(0, 0, 0, 360);
      sky.addColorStop(0, "#464b9a");
      sky.addColorStop(0.55, "#f88b9e");
      sky.addColorStop(0.8, "#ffde9c");
      g.fillStyle = sky;
      g.fillRect(0, 0, 640, 360);
      g.fillStyle = "#fff4c4";
      g.beginPath();
      g.arc(410, 158 + i * 0.4, 45, 0, Math.PI * 2);
      g.fill();
      for (let k = 0; k < 4; k++) {
        g.fillStyle = ["#b16a8a", "#7a4979", "#4d3362", "#272041"][k];
        g.beginPath();
        g.moveTo(0, 360);
        for (let x = 0; x <= 640; x += 3) {
          const t = x + i * (k + 1) * 0.6;
          g.lineTo(
            x,
            190 +
              k * 41 +
              30 * Math.sin(0.016 * t + k) +
              16 * Math.cos(t * 0.032 + k * 4) +
              2 * Math.sin(t * 0.6),
          );
        }
        g.lineTo(640, 360);
        g.fill();
      }
      track.requestFrame();
      await new Promise((r) => setTimeout(r, 60));
    }
    recorder.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()));
  });
  clip = Buffer.from(raw);
  assert.ok(clip.length > 500);
  const load = async (src, title = "") => {
    await p.locator("video").evaluate(
      async (v, { src, title }) => {
        v.title = title;
        v.src = src;
        await v.play();
      },
      { src, title },
    );
    await p.waitForFunction(
      () => document.querySelector("video").videoWidth > 0,
    );
  };
  const menu = async () => {
    await p
      .locator("#layer")
      .click({ button: "right", position: { x: 225, y: 118 } });
    await railButton(p, "Baixar vídeo", false);
  };
  const save = async () => {
    await menu();
    await railButton(p, "Baixar vídeo");
  };
  const complete = async (n, expected, content = clip) => {
    await until(
      home,
      async (n) =>
        (await chrome.downloads.search({ state: "complete" })).length >= n,
      n,
      { timeout: 8500 },
    );
    const items = await home.evaluate(() =>
      chrome.downloads.search({ state: "complete", orderBy: ["-startTime"] }),
    );
    const item = items[0];
    assert.equal(items.length, n);
    assert.equal(path.resolve(path.dirname(item.filename)), path.resolve(dir));
    assert.match(path.basename(item.filename), expected);
    if (content)
      assert.ok(
        fs.readFileSync(item.filename).equals(content),
        "Os bytes do arquivo são os do vídeo",
      );
    assert.equal(ctx.pages().length, 2);
    console.log("OK", path.basename(item.filename), item.fileSize, "bytes");
    return item.filename;
  };
  await load(base + "Serra.webm?session=demonstracao#t=0");
  await menu();
  if (process.env.ORLA_VIDEO_SHOT)
    await p.screenshot({ path: process.env.ORLA_VIDEO_SHOT });
  await railButton(p, "Baixar vídeo");
  await complete(1, /^Serra\.webm$/);
  await menu();
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await complete(2, /^Serra \(1\)\.webm$/);
  assert.equal(await p.locator("video").evaluate((v) => v.paused), false);
  await load(base + "stream?key=dados", "Arquivo sem extensão");
  await save();
  await complete(3, /^Arquivo sem extensão\.webm$/);
  const blob = await p.evaluate(async () =>
    URL.createObjectURL(await (await fetch("/clipe.webm")).blob()),
  );
  await load(blob, "Exemplo local");
  await save();
  await complete(4, /^Exemplo local\.webm$/);
  await load(
    "data:video/webm;base64," + clip.toString("base64"),
    "Vídeo embutido",
  );
  await save();
  await complete(5, /^Vídeo embutido\.webm$/);
  assert.equal(await p.locator("video").evaluate((v) => v.paused), false);
  const deny = async () => {
    await save();
    await railButton(p, "Fechar", false);
    await p.keyboard.press("Escape");
  };
  await p.locator("video").evaluate((v) => v.controlsList.add("nodownload"));
  await deny();
  await p.locator("video").evaluate((v) => {
    v.controlsList.remove("nodownload");
    v.src = "/expired.mp4";
  });
  await deny();
  await p.locator("video").evaluate((v) => {
    v.src = "/list.m3u8";
  });
  await deny();
  await p.locator("video").evaluate((v) => {
    v.srcObject = document.createElement("canvas").captureStream(2);
  });
  await deny();
  await p.waitForTimeout(350);
  assert.equal(
    (await home.evaluate(() => chrome.downloads.search({ state: "complete" })))
      .length,
    5,
  );
  assert.equal(fs.readdirSync(dir).length, 5);
  console.log(
    "OK sem arquivo falso em restrições, login, manifesto ou transmissão ao vivo",
  );
  await p.locator("video").evaluate((v) => {
    v.srcObject.getTracks().forEach((t) => t.stop());
    v.srcObject = null;
  });
  await load(
    base.replace("127.0.0.1", "localhost") + "cdn.webm",
    "Outro domínio",
  );
  await save();
  await complete(6, /^Outro domínio\.webm$/);
  await load(base + "painel.webm");
  await menu();
  await railButton(p, "Enviar para o Orla Player");
  await until(home, () => !document.hidden);
  const box = await railButton(home, "Flutuar", false);
  await home.mouse.click(box.x + 112, box.y + 70, { button: "right" });
  await railButton(home, "Baixar vídeo");
  await complete(7, /^painel\.webm$/);
  await home.mouse.move(box.x + 16, box.y + 12);
  await railButton(home, "Fechar e pausar");
  await until(
    home,
    async () => {
      const key = "player:" + (await chrome.windows.getCurrent()).id;
      return !(await chrome.storage.session.get(key))[key];
    },
    null,
    { timeout: 4500 },
  );
  await p.bringToFront();
  if (samples.size) {
    const checkStreams = (file, height) => {
      if (!process.env.ORLA_FFPROBE) return;
      const probe = spawnSync(
        process.env.ORLA_FFPROBE,
        [
          "-v",
          "error",
          "-of",
          "json",
          "-show_entries",
          "stream=codec_type,codec_name,height:format=duration",
          file,
        ],
        { windowsHide: true },
      );
      assert.equal(probe.status, 0);
      const details = JSON.parse(probe.stdout);
      assert.deepEqual(details.streams.map((s) => s.codec_name).sort(), [
        "aac",
        "h264",
      ]);
      assert.ok(Math.abs(Number(details.format.duration) - 4) < 0.2);
      if (height) {
        assert.equal(
          details.streams.find((s) => s.codec_type === "video").height,
          height,
        );
        const decoded = spawnSync(
          process.env.ORLA_FFMPEG,
          [
            "-nostdin",
            "-v",
            "error",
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
          ],
          { windowsHide: true, timeout: 14000 },
        );
        assert.equal(decoded.status, 0, String(decoded.stderr));
      }
      console.log("OK H.264, AAC e duração", details.format.duration);
    };
    const prepare = async (file, title, height) => {
      await p.locator("video").evaluate(
        (v, { file, title }) => {
          v.preload = "none";
          v.pause();
          v.title = title;
          v.src = file;
          v.load();
        },
        { file, title },
      );
      await p.waitForTimeout(160);
      if (height) {
        await menu();
        await railButton(p, "Escolher qualidade");
        await railButton(p, height + "p");
      } else await save();
    };
    await prepare("/demo.mp4", "Vídeo MP4");
    checkStreams(
      await complete(8, /^Vídeo MP4\.mp4$/, samples.get("/demo.mp4")),
    );
    await prepare("/variantes.m3u8", "Em partes");
    checkStreams(
      await complete(
        9,
        /^Em partes\.mp4$/,
        Buffer.concat(
          [
            "/inicio.mp4",
            ...Array.from({ length: 4 }, (_, i) => "/parte-" + i + ".m4s"),
          ].map((file) => samples.get(file)),
        ),
      ),
    );
    await prepare("/faixas.m3u8", "Intervalos");
    checkStreams(
      await complete(10, /^Intervalos\.ts$/, samples.get("/faixas.ts")),
    );
    await prepare("/cancelar.m3u8", "Cancelado");
    await railButton(p, "Cancelar download");
    await p.waitForTimeout(2100);
    assert.equal(fs.readdirSync(dir).length, 10);
    // Chromium may preload its own rendition with Sec-Fetch-Dest: video.
    // Only count fetches made for assembly after the menu action.
    assert.ok(
      !hits.some(([file, dest]) => file === "/nao.m3u8" && dest === "empty"),
    );
    console.log("OK variante, intervalos e cancelamento sem arquivo parcial");
    let completed = 10;
    for (const [file, format] of [
      ["/trilhas.m3u8", "HLS"],
      ["/filme.mpd", "DASH"],
    ]) {
      for (const height of [180, 360]) {
        const title = format + " " + height;
        await prepare(file, title, height);
        checkStreams(
          await complete(
            ++completed,
            new RegExp("^" + title + "\\.mp4$"),
            null,
          ),
          height,
        );
      }
    }
    for (const file of ["protegido", "live", "terceiros", "extenso"]) {
      const start = hits.length;
      await prepare("/" + file + ".mpd", "Inválido");
      await railButton(p, "Fechar", false);
      await p.keyboard.press("Escape");
      assert.ok(!hits.slice(start).some(([url]) => url.endsWith(".m4s")), file);
      console.log("OK lista recusada sem buscar as partes", file);
    }
    assert.equal(fs.readdirSync(dir).length, 14);
    console.log("OK HLS com áudio separado e DASH em 180p e 360p");
  }
  let n = samples.size ? 14 : 7;
  await load(base + "original.webm");
  await p.evaluate(() => {
    const box = document.createElement("div");
    box.style.cssText =
      "position:absolute;top:35px;right:30px;width:310px;height:174px;z-index:3";
    const video = document.createElement("video");
    video.id = "segundo";
    video.muted = true;
    video.src = "/redirecionar.webm";
    video.title = "Segundo vídeo";
    box.append(video);
    document.body.append(box);
    return video.play();
  });
  await p.locator("#segundo").click({ button: "right" });
  await railButton(p, "Baixar vídeo");
  await complete(++n, /^Segundo vídeo\.webm$/);
  await p.locator("#segundo").click({ button: "right" });
  await railButton(p, "Baixar vídeo", false);
  await p.locator("#segundo").evaluate(async (v) => {
    v.src = "/trocado.webm";
    await v.play();
  });
  await railButton(p, "Baixar vídeo");
  await railButton(p, "Fechar", false);
  await p.keyboard.press("Escape");
  assert.ok(
    !hits.some(([file, dest]) => file === "/trocado.webm" && dest === "empty"),
  );
  await p.evaluate(() => {
    const embedded = document.createElement("iframe");
    embedded.id = "terceiro";
    embedded.src = "/";
    embedded.style.cssText =
      "position:absolute;top:55px;left:180px;width:640px;height:480px;z-index:4";
    document.body.append(embedded);
  });
  const child = p.frameLocator("#terceiro");
  await child.locator("video").evaluate(async (v) => {
    v.src = "/outro.webm";
    v.title = "Vídeo em quadro";
    await v.play();
  });
  await child.locator("#layer").click({ button: "right" });
  await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Enter");
  await complete(++n, /^Vídeo em quadro\.webm$/);
  console.log(
    "OK vídeo selecionado, redirecionamento, troca da fonte e quadro incorporado",
  );
};
try {
  await run();
} catch (err) {
  if (home)
    console.log(
      await home
        .evaluate(async () =>
          (await chrome.downloads.search({})).map((x) => [
            x.id,
            x.state,
            x.mime,
            x.error,
            x.byExtensionId?.length,
            x.filename.split(/[/\\]/).pop(),
          ]),
        )
        .catch(() => []),
    );
  console.log(hits.slice(-12));
  if (p && process.env.ORLA_VIDEO_SHOT)
    await p
      .screenshot({
        path: process.env.ORLA_VIDEO_SHOT.replace(".png", "-erro.png"),
      })
      .catch(() => {});
  throw err;
} finally {
  await ctx?.close().catch(() => {});
  server.close();
  const actual = fs.realpathSync(root);
  if (
    path.dirname(actual) === fs.realpathSync(os.tmpdir()) &&
    path.basename(actual).startsWith("orla-download-test-")
  )
    fs.rmSync(actual, { recursive: true, maxRetries: 10, retryDelay: 170 });
}
