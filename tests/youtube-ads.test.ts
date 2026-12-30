import { test } from "node:test";
import assert from "node:assert/strict";
import {
  filterPlayer,
  filterPlayerText,
  filterReply,
} from "../shields/youtube-data";
import { playerStream } from "../shields/youtube-stream";

const content = {
  videoDetails: { videoId: "orlaLocal01", title: 'Fração 🍎 {" } \\ " [x] ' },
  playabilityStatus: { status: "OK" },
  streamingData: { formats: [{ itag: 18, url: "https://filme.orla.test/v" }] },
  adBreakHeartbeatParams: "original",
  captions: { tracks: ["pt-BR", "en"] },
  endscreen: { adSlots: ["different field"] },
};
const ads = {
  adPlacements: [{ at: 0 }, { at: 100 }],
  adSlots: [{ name: "antes" }],
  playerAds: [{ sample: "abc" }],
};
const initial = () => structuredClone({ ...content, ...ads });
const next = { watchNextResponse: { title: "Próxima", ...ads } };

test("Remove só as três agendas do player, preservando o objeto e as faixas", () => {
  const data = initial();
  const tracks = data.streamingData;
  assert.equal(filterPlayer(data), true);
  assert.deepEqual(data, content);
  assert.equal(data.streamingData, tracks);
  assert.equal(filterPlayer(data), false);
  for (const [key, value] of Object.entries(ads)) {
    const partial = { ...content, [key]: value };
    assert(filterPlayer(partial));
    assert.deepEqual(partial, content);
  }
});

test("Não altera erro, login, transmissão protegida ou formato desconhecido", () => {
  for (const patch of [
    { playabilityStatus: { status: "LOGIN_REQUIRED" } },
    { playabilityStatus: { status: "ERROR" } },
    { videoDetails: { videoId: "curto" } },
    { streamingData: null },
    { streamingData: {} },
    { streamingData: [] },
    { streamingData: { formats: [null] } },
    { streamingData: { licenseInfos: [{}] } },
    { streamingData: { drmParams: {} } },
    { streamingData: { formats: [{ drmFamilies: ["test"] }] } },
    { streamingData: { adaptiveFormats: [{ drmTrackType: "test" }] } },
    { streamingData: { adaptiveFormats: {} } },
    { playerAds: "unknown" },
  ]) {
    const data = { ...initial(), ...patch };
    const before = JSON.stringify(data);
    assert(!filterPlayer(data));
    assert.equal(JSON.stringify(data), before);
    assert.equal(filterPlayerText(before), before);
  }
  const frozen = Object.freeze(initial());
  assert(!filterPlayer(frozen));
  assert.deepEqual(frozen, initial());
  let read = false;
  const guarded = Object.defineProperty(initial(), "adSlots", {
    get() {
      read = true;
      return [];
    },
  });
  assert(!filterPlayer(guarded));
  assert.equal(read, false);
  assert(Object.hasOwn(guarded, "adPlacements"));
});

test("Respostas em lote não alteram recomendações ou ocorrências aninhadas", () => {
  const batch = [next, { playerResponse: initial() }];
  assert(filterReply(batch));
  assert.deepEqual(batch, [next, { playerResponse: content }]);
  const prefix = ")]}'\n";
  for (const [payload, result] of [
    [initial(), content],
    [
      [{ playerResponse: initial() }, next],
      [{ playerResponse: content }, next],
    ],
  ]) {
    const after = filterPlayerText(prefix + JSON.stringify(payload));
    assert(after.startsWith(prefix));
    assert.deepEqual(JSON.parse(after.slice(prefix.length)), result);
  }
  for (const value of [
    "",
    ' {"playerAds":[',
    "  " + JSON.stringify(next),
    JSON.stringify(content),
  ]) {
    assert.equal(filterPlayerText(value), value);
  }
});

const encode = (text: string) => new TextEncoder().encode(text);
const decode = (bytes: Uint8Array) =>
  new TextDecoder("utf-8", { fatal: true }).decode(bytes);
async function readParts(parts: Uint8Array[]) {
  const stream = new ReadableStream<Uint8Array>({
    start(out) {
      for (const chunk of parts) out.enqueue(chunk);
      out.close();
    },
  });
  return new Uint8Array(
    await new Response(stream.pipeThrough(playerStream())).arrayBuffer(),
  );
}

test("Resposta em partes preserva UTF-8, pontuação nas strings e os bytes das recomendações", async () => {
  const item = encode(JSON.stringify(initial()));
  assert.deepEqual(
    JSON.parse(decode(await readParts([item.slice(0, 4), item.slice(4)]))),
    content,
  );
  const prefix = ")]}'\n[  ";
  const tail = ", \n" + JSON.stringify(next, null, 2) + "  ]";
  const bytes = encode(
    prefix + JSON.stringify({ playerResponse: initial() }) + tail,
  );
  for (const width of [1, 2, 5, 31, bytes.length]) {
    const output = decode(
      await readParts(
        Array.from({ length: Math.ceil(bytes.length / width) }, (_, i) =>
          bytes.subarray(i * width, (i + 1) * width),
        ),
      ),
    );
    assert(output.startsWith(prefix));
    assert(output.endsWith(tail));
    assert.deepEqual(JSON.parse(output.slice(prefix.indexOf("["))), [
      { playerResponse: content },
      next,
    ]);
  }
});

test(
  "O player é entregue antes de o segundo bloco chegar",
  { timeout: 3000 },
  async () => {
    let send!: ReadableStreamDefaultController<Uint8Array>;
    const reader = new ReadableStream<Uint8Array>({
      start(out) {
        send = out;
      },
    })
      .pipeThrough(playerStream())
      .getReader();
    send.enqueue(encode("[" + JSON.stringify({ playerResponse: initial() })));
    let first = "";
    do {
      const { value, done } = await reader.read();
      assert(!done);
      first += decode(value);
    } while (!first.endsWith("}"));
    assert.deepEqual(JSON.parse(first + "]"), [{ playerResponse: content }]);
    send.enqueue(encode("]"));
    send.close();
    assert.equal(decode((await reader.read()).value!), "]");
    assert((await reader.read()).done);
  },
);

test("Fluxos fora do formato, truncados ou grandes passam sem perda de bytes", async () => {
  for (const bytes of [
    encode("[" + JSON.stringify({ playerResponse: initial() }).slice(0, -4)),
    encode("unexpected " + JSON.stringify({ playerResponse: initial() })),
    encode("[ " + JSON.stringify({ playerResponse: content }) + " ]"),
    encode('[{"playerResponse": {broken}}]'),
    new Uint8Array([91, 123, 34, 255, 34, 125, 93]),
    encode(
      "[" +
        JSON.stringify({
          playerResponse: initial(),
          metadata: "x".repeat(2 * 1024 * 1024),
        }) +
        "]",
    ),
  ]) {
    const result = await readParts([bytes.subarray(0, 11), bytes.subarray(11)]);
    assert.deepEqual(result, bytes);
  }
});
