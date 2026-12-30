import assert from "node:assert/strict";
import test from "node:test";
import {
  mediaHost,
  streamChoices,
  selectStream,
  estimatedBytes,
  overQueueLimit,
  queueLimit,
  unavailableStream,
  liveStream,
  changedStream,
} from "../core/video-provider";
import { playlist } from "../core/video-hls";
import { dashPath } from "../core/video-dash";
import { restrictedVideo, localLink } from "../core/video-file";

const id = "orlaLocal01",
  origin = "https://video.example.googlevideo.com";
const address = origin + "/videoplayback?id=chosen";
const format = {
  lastModified: "1",
  bitrate: 800000,
  approxDurationMs: "4000",
  contentLength: "98000",
};
const media = () => ({
  id,
  declared: address,
  duration: 4,
  config: "AA==",
  version: "2.0.1",
  formats: [
    {
      ...format,
      itag: 134,
      mimeType: 'video/mp4; codecs="avc1.4D401E"',
      height: 360,
      width: 640,
      qualityLabel: "360p",
    },
    {
      ...format,
      itag: 136,
      mimeType: 'video/mp4; codecs="avc1.4D401F"',
      height: 720,
      width: 1280,
      qualityLabel: "720p60",
    },
    {
      ...format,
      itag: 140,
      mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      audioQuality: "AUDIO_QUALITY_MEDIUM",
    },
  ],
});
test("A fila aceita só o endpoint de mídia HTTPS do vídeo selecionado", () => {
  assert.equal(mediaHost(address)?.href, address);
  for (const url of [
    null,
    "file:///test",
    origin + "/videoplayback",
    address + "#fragment",
    address + "&id=two",
    address.replace("https:", "http:"),
    address.replace(".com/", ".com:8080/"),
    address.replace("https://", "https://x@"),
    address.replace("googlevideo.com", "googlevideo.com.test"),
    address.replace("videoplayback", "other"),
  ])
    assert.equal(mediaHost(url), undefined);
  for (const fields of [
    { id: "orlaLocal02" },
    { duration: Infinity },
    { declared: address + "2" },
    { config: "" },
    { version: "abc" },
    { formats: [] },
  ]) {
    assert.throws(
      () => streamChoices({ ...media(), ...fields }, id, "Vídeo", address),
      {
        message: unavailableStream,
      },
    );
  }
  for (const [reason, message] of [
    ["protected", restrictedVideo],
    ["live", liveStream],
    ["changed", changedStream],
  ] as const)
    assert.throws(() => streamChoices(reason, id, "Vídeo", address), {
      message,
    });
});
test("A resolução escolhida não depende da reprodução nem da ordem das pistas", () => {
  const options = streamChoices(media(), id, "Aula.mp4", address);
  assert.deepEqual(
    options.map((x) => x.height),
    [720, 360],
  );
  assert.equal(selectStream(options, undefined, 360).height, 360);
  assert.equal(selectStream(options, 720, 360).title, "Aula");
  assert.equal(selectStream(options, 720, 360).picture.itag, 136);
  assert.equal(selectStream(options, 720, 360).audio.itag, 140);
  assert.equal(estimatedBytes(options[0].picture, options[0].audio), 196000);
  assert.throws(() => selectStream(options, 1080));
  const big = media();
  big.formats[1].contentLength = String(queueLimit);
  assert.deepEqual(
    streamChoices(big, id, "Vídeo", address).map((x) => x.height),
    [360],
  );
  big.formats[0].contentLength = String(queueLimit);
  assert.throws(() => streamChoices(big, id, "Vídeo", address), {
    message: overQueueLimit,
  });
});
test("A fila não guarda campos extras da página e descarta faixas truncadas", () => {
  const data = media();
  const audio = data.formats[2];
  Object.assign(audio, {
    other: "descartar",
    audioTrack: { audioIsDefault: true, other: "descartar" },
  });
  data.formats.push({ ...audio, itag: 141, bitrate: 999999 });
  const [item] = streamChoices(data, id, "Orla", address);
  assert.ok(!JSON.stringify(item).includes("descartar"));
  for (const f of data.formats.slice(2)) f.approxDurationMs = "2000";
  assert.throws(() => streamChoices(data, id, "Orla", address), {
    message: unavailableStream,
  });
});
test("HLS seleciona a faixa padrão do grupo certo e evita confundir resoluções", () => {
  const base = new URL("https://site.test/lista.m3u8");
  const list = [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="som",DEFAULT=NO,URI="outra.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="som",DEFAULT=YES,URI="voz.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=60000,RESOLUTION=640x360,AUDIO="som"',
    "um.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=640000,RESOLUTION=1280x720,AUDIO="som"',
    "dois.m3u8",
  ].join("\n");
  assert.deepEqual(playlist(list, base, 360), {
    variant: "https://site.test/um.m3u8",
    audio: "https://site.test/voz.m3u8",
  });
  assert.deepEqual(playlist(list, base), {
    variant: "https://site.test/dois.m3u8",
    audio: "https://site.test/voz.m3u8",
  });
  assert.throws(() => playlist(list, base, 144));
  assert.throws(() =>
    playlist(list.replace("voz.m3u8", "https://outro.test/voz.m3u8"), base),
  );
  assert.throws(() =>
    playlist(list.replace("voz.m3u8", "file:///voz.m3u8"), base),
  );
});
test("Modelos DASH só expandem identificadores e números limitados à origem", () => {
  assert.equal(
    dashPath(
      "t-$RepresentationID$-$Number%05d$-$Time$-$Bandwidth$.m4s",
      "v1",
      900,
      3,
      61,
    ),
    "t-v1-00003-61-900.m4s",
  );
  for (const name of ["$Unknown$", "$Number%099d$", "$Time", ""])
    assert.throws(() => dashPath(name, "1", 5, 3, 0));
  assert.throws(() =>
    dashPath("$RepresentationID$.mp4", "//other.test", 9, 1, 0),
  );
  assert.throws(() =>
    localLink("//outro.test/1.m4s", new URL("https://fonte.test/filme.mpd")),
  );
});
