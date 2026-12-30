import assert from "node:assert/strict";
import test from "node:test";
import {
  fileFormat,
  isPlaylist,
  mediaFormat,
  mediaURL,
  noVideoFile,
  responseFormat,
  restrictedVideo,
  videoFilename,
} from "../core/video-file";
import { playlist } from "../core/video-hls";

test("Download usa apenas HTTP(S) e mantém parâmetros do vídeo fora do arquivo", () => {
  const normal = mediaURL("https://video.test/cena.MP4?ref=exemplo#t=45")!;
  assert.equal(normal.href, "https://video.test/cena.MP4?ref=exemplo");
  assert.equal(fileFormat(normal), "mp4");
  assert.equal(mediaFormat("video/WebM; codecs=vp8"), "webm");
  assert.equal(responseFormat("video/webm", normal), "webm");
  assert.equal(responseFormat("application/octet-stream", normal), "mp4");
  for (const value of [
    "file:///file.mp4",
    "javascript:alert(0)",
    "chrome://settings/",
    "data:video/mp4,123",
    "blob:https://video.test/1",
    "ftp://video.test/",
    "https://x:y@video.test/",
    "/a.mp4",
    true,
    null,
    {},
  ])
    assert.equal(mediaURL(value), undefined);
  for (const value of [
    "text/html",
    "text/plain",
    "application/zip",
    "audio/mpeg",
    "application/exe",
    "application/json",
    "application/vnd.apple.mpegurl",
    "application/dash+xml",
    "constructor",
  ])
    assert.equal(responseFormat(value, normal), undefined);
  for (const path of [
    "list.m3u8",
    "film.mpd",
    "film.m4s",
    "list.ism/Manifest",
  ]) {
    const u = new URL(path, normal);
    assert.ok(isPlaylist(u));
    assert.equal(responseFormat("video/mp4", u), undefined);
  }
});
test("Nome local sem diretório, caminho reservado ou extensão executável", () => {
  assert.equal(
    videoFilename(" Um dia na serra.mp4 ", "webm"),
    "Um dia na serra.webm",
  );
  assert.equal(videoFilename("COM1.mov", "mp4"), "Vídeo do Orla.mp4");
  for (const raw of [
    "",
    "NUL",
    "con",
    "AUX.",
    "..\\..\\..\\Downloads/a.exe",
    "<>:?\\*\n\u202e.avi.exe",
    "✨".repeat(300),
  ]) {
    const result = videoFilename(raw, "webm");
    assert.ok(!/[\\/<>:?*\p{Cc}\p{Cf}]/u.test(result));
    assert.equal(result.indexOf("."), result.length - 5);
    assert.ok(Buffer.byteLength(result) < 250);
  }
  assert.throws(() => videoFilename("x", "exe"), { message: noVideoFile });
});
const base = new URL("https://video.test/itens/a.m3u8");
test("Listas HLS completas e públicas respeitam os intervalos, a ordem e a origem", () => {
  const result = playlist(
    '#EXTM3U\n#EXT-X-MAP:URI="f.mp4",BYTERANGE="100@0"\n#EXTINF:1,\n#EXT-X-BYTERANGE:10@100\nf.mp4\n#EXTINF:2,\n#EXT-X-BYTERANGE:20\nf.mp4\n#EXT-X-ENDLIST',
    base,
  );
  const url = "https://video.test/itens/f.mp4";
  assert.deepEqual(result, {
    format: "mp4",
    parts: [
      { url, range: { start: 0, end: 99 } },
      { url, range: { start: 100, end: 109 } },
      { url, range: { start: 110, end: 129 } },
    ],
  });
  assert.deepEqual(
    playlist(
      "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=14\nlo.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=32\nhi.m3u8",
      base,
    ),
    { variant: "https://video.test/itens/hi.m3u8" },
  );
});
test("Recusa transmissão em curso, proteção, lacunas e partes fora da origem antes de baixar", () => {
  const vod = "#EXTINF:1,\na.ts\n#EXT-X-ENDLIST";
  for (const key of [
    "#EXT-X-SESSION-KEY:METHOD=SAMPLE-AES",
    '#EXT-X-KEY:METHOD=AES-128,URI="x"',
  ])
    assert.throws(() => playlist("#EXTM3U\n" + key + "\n" + vod, base), {
      message: restrictedVideo,
    });
  for (const body of [
    "#EXTINF:1,\na.ts",
    "#EXT-X-GAP\n" + vod,
    "#EXT-X-DISCONTINUITY\n" + vod,
    '#EXT-X-STREAM-INF:BANDWIDTH=100,AUDIO="som"\ne.m3u8',
    "#EXTINF:2,\n#EXT-X-BYTERANGE:4\na.ts\n#EXT-X-ENDLIST",
    "#EXT-X-ENDLIST",
    ...[
      "https://externo.test/v.ts",
      "file:///x.ts",
      "data:text/plain,a",
      "https://user@video.test/x.ts",
    ].map((v) => vod.replace("a.ts", v)),
  ])
    assert.throws(() => playlist("#EXTM3U\n" + body, base));
});
