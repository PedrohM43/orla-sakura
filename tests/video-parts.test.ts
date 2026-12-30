import assert from "node:assert/strict";
import test from "node:test";
import {
  clearInit,
  mediaInit,
  youtubeItem,
  youtubePage,
} from "../core/video-site";

test("YouTube fica limitado à origem HTTPS e à identidade do vídeo selecionado", () => {
  for (const host of ["www.youtube.com", "m.youtube.com", "youtube.com"]) {
    const base = "https://" + host + "/";
    assert.equal(youtubePage(new URL(base)), true);
    for (const path of [
      "watch?x=1&v=orlaLocal01&t=60",
      "shorts/orlaLocal01",
      "live/orlaLocal01/",
    ]) {
      assert.equal(youtubeItem(new URL(path, base)), "orlaLocal01");
    }
    for (const path of [
      "",
      "watch?v=errado",
      "embed/orlaLocal01",
      "watch",
      "results?search_query=orlaLocal01",
    ])
      assert.equal(youtubeItem(new URL(path, base)), undefined);
  }
  for (const base of [
    "https://youtube.com.example",
    "https://notyoutube.com",
    "http://youtube.com",
    "https://x@youtube.com",
    "https://music.youtube.com",
    "https://youtube.com:8444",
    "https://studio.youtube.com",
  ]) {
    const u = new URL(base + "/watch?v=orlaLocal01");
    assert.equal(youtubePage(u), false);
    assert.equal(youtubeItem(u), undefined);
  }
});
const bytes = (text: string) => Uint8Array.from(text, (l) => l.charCodeAt(0));
test("O adaptador rejeita inicialização protegida, formatos trocados e fragmentos sem início", () => {
  const head = "\0\0\0\x18ftypisom\0\0\0\0moov";
  assert.equal(mediaInit(bytes(head)), "mp4");
  assert.ok(clearInit(bytes(head + "av01"), "video/mp4"));
  assert.ok(!clearInit(bytes(head), "video/webm"));
  assert.ok(!clearInit(bytes("\0\0\0\0moofmdat"), "video/mp4"));
  assert.ok(!clearInit(bytes("\0\0\0\0ftyp"), "audio/mp4"));
  for (const tag of ["pssh", "sinf", "encv", "enca", "tenc", "senc"])
    assert.ok(!clearInit(bytes(head + tag), "video/mp4"));
  assert.ok(clearInit(bytes(head + "mdat" + "sinf"), "video/mp4"));
});
test("WebM exige os dados das faixas e recusa marcadores de proteção antes do primeiro bloco", () => {
  const h = "\x1aE\xdf\xa3webm\x16T\xaek";
  assert.equal(mediaInit(bytes(h)), "webm");
  assert.ok(clearInit(bytes(h + "OpusHead"), "audio/webm"));
  assert.ok(!clearInit(bytes(h), "audio/mp4"));
  for (const tag of ["m\x80", "P5", "G\xe1"])
    assert.ok(!clearInit(bytes(h + tag), "audio/webm"));
  assert.ok(clearInit(bytes(h + "\x1fC\xb6uP5"), "video/webm"));
  assert.ok(!clearInit(bytes("\x1aE\xdf\xa3...."), "video/webm"));
});
