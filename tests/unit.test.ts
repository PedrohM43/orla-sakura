import { test } from "node:test";
import assert from "node:assert/strict";
import { summarize, overProcessBudget } from "../core/processes";
import { bind, keyOf, defaultKeys, rules, safeRules } from "../core/customize";
import { strip } from "../shields/params";
import {
  canSleep,
  defaults,
  destination,
  matches,
  overBudget,
  validLink,
} from "../core/settings";
import { derive, open, seal, validate } from "../sync/crypto";
import { entries } from "../sync/vault";
test("monitora sem duplicar processos compartilhados nem acionar descarte pelo consumo de outra aba", () => {
  const own = {
    type: "renderer",
    id: 8,
    tasks: [{ tabId: 10 }, { tabId: 10 }],
    privateMemory: 30 * 1048576,
    cpu: 2.5,
    network: 200,
  };
  const shared = {
    ...own,
    id: 9,
    tasks: [{ tabId: 10 }, { tabId: 11 }],
    privateMemory: 100 * 1048576,
  };
  const usage = summarize(
    { a: own, b: shared, c: shared, d: { ...own, id: 88, type: "browser" } },
    10,
  );
  assert.deepEqual(usage, {
    count: 2,
    ownCount: 1,
    cpu: 5,
    network: 400,
    ram: 130 * 1048576,
    ownRam: 30 * 1048576,
  });
  const options = { ...defaults, monitor: true, ramLimit: 64, processLimit: 1 };
  assert.equal(overProcessBudget(usage, options), false);
  assert.equal(overProcessBudget(usage, { ...options, ramLimit: 24 }), true);
  const second = summarize(
    { a: own, b: { ...own, id: 42, network: undefined } },
    10,
  );
  assert.equal(overProcessBudget(second, options), true);
  assert.equal(
    overProcessBudget(second, { ...options, monitor: false }),
    false,
  );
  assert.equal(second?.network, undefined);
  assert.equal(summarize({ a: own }, 11), undefined);
});
test("aceita somente tamanhos CSS declarados e dentro da faixa", () => {
  assert.deepEqual(rules("--tile-gap: 16px; --panel-width:490px;"), {
    "--tile-gap": "16px",
    "--panel-width": "490px",
  });
  for (const s of [
    "a{display:none}",
    "--tile-gap: url(https://example.test)",
    "--tile-gap:55px;",
    "--tile-gap:6px;--tile-gap:9px",
    "--text-size:0px",
    "--panel-width:400px !important",
    "--text-size:var(--other)",
    "--accent: #abcdef",
  ]) {
    assert.throws(() => rules(s));
    assert.deepEqual(safeRules(s), {});
  }
});
test("remapeia ações do Orla sem duplicar o atalho", () => {
  assert.equal(
    keyOf({
      ctrlKey: true,
      altKey: false,
      metaKey: false,
      shiftKey: true,
      key: "j",
    }),
    "Ctrl+Shift+J",
  );
  assert.equal(
    keyOf({
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      shiftKey: false,
      key: "k",
    }),
    "",
  );
  assert.throws(() => bind(defaultKeys, "privacy", "Ctrl+K"));
  assert.equal(bind(defaultKeys, "commands", "Alt+U").commands, "Alt+U");
});
test("limpa chaves sem reserializar a URL", () => {
  assert.equal(
    strip("https://test.local/a?utm_any=2&x=%2f&x=+&fbclid=abc#frag?gclid=1"),
    "https://test.local/a?x=%2f&x=+#frag?gclid=1",
  );
  assert.equal(
    strip("http://site.test/?GCLID=2&%75tm_X=y#ok"),
    "http://site.test/#ok",
  );
  for (const url of [
    "https://site.test/?sig=abc&utm_foo=x",
    "https://site.test/?utm_source=x&X-Amz-Signature=z",
    "file:///tmp?gclid=3",
    "https://site.test/#?utm_x=z",
    "https://site.test/?%ZZ=2",
  ])
    assert.equal(strip(url), url);
});
test("URLs e pesquisa rejeitam protocolos ativos e credenciais", () => {
  for (const bad of [
    "javascript:alert(1)",
    "file:///D:/private",
    "mailto:teste",
    "data:text/html,abc",
    "https://a:b@example.org",
  ])
    assert.throws(() => validLink(bad));
  assert.equal(destination("exemplo.org", "Bing"), "https://exemplo.org/");
  assert.equal(
    destination("pôr do sol", "DuckDuckGo"),
    "https://duckduckgo.com/?q=p%C3%B4r%20do%20sol",
  );
  assert.equal(
    destination("localhost:4000", "Google"),
    "https://localhost:4000/",
  );
  assert.throws(() => destination("javascript:alert(1)", "Google"));
});
test("exceções respeitam limites de domínio", () => {
  assert(matches("s.example.org", ["example.org"]));
  assert(!matches("badexample.org", ["example.org"]));
});
test("proteger abas em uso, fixadas, ativas, em split, incertas ou recentes", () => {
  const now = Date.now(),
    tab = {
      url: "https://a.test/",
      lastAccessed: now - 40 * 60000,
      status: "complete" as const,
    };
  assert(canSleep(tab, defaults, now));
  for (const update of [
    { active: true },
    { pinned: true },
    { highlighted: true },
    { audible: true },
    { discarded: true },
    { autoDiscardable: false },
    { splitViewId: 0 },
    { url: "chrome://settings/" },
    { lastAccessed: undefined },
    { lastAccessed: now },
  ])
    assert(!canSleep({ ...tab, ...update }, defaults, now));
  assert(!canSleep(tab, { ...defaults, sleep: 0 }, now));
  assert(!canSleep(tab, { ...defaults, exclude: ["a.test"] }, now));
});
test("meta de heap desativada, indisponível e no limiar", () => {
  assert(!overBudget(500 * 1048576, 0));
  assert(!overBudget(undefined, 64));
  assert(!overBudget(Infinity, 64));
  assert(!overBudget(128 * 1048576 - 1, 128));
  assert(overBudget(128 * 1048576, 128));
  const t = {
    url: "https://example.org/",
    lastAccessed: 200000,
    status: "complete" as const,
  };
  assert(!canSleep(t, defaults, 320000));
  assert(canSleep(t, defaults, 320000, true));
  assert(!canSleep({ ...t, active: true }, defaults, 320000, true));
});
test("cofre autenticado, sal, IV, separação de contexto e senha errada", async () => {
  const data = [
    { site: "https://example.org", user: "orla", password: "senha-sintetica" },
  ];
  const secret = await derive("teste-somente-123");
  const box = await seal(data, secret, "vault");
  assert.equal(secret.key.extractable, false);
  assert.notEqual(box.iv, (await seal(data, secret, "vault")).iv);
  assert.notEqual(secret.salt, (await derive("teste-somente-123")).salt);
  assert.deepEqual(
    await open(box, await derive("teste-somente-123", box.salt), "vault"),
    data,
  );
  assert(!JSON.stringify(box).includes(data[0].password));
  await assert.rejects(
    open(box, await derive("outra-frase-somente", box.salt), "vault"),
  );
  await assert.rejects(open({ ...box, context: "sync" }, secret, "sync"));
  await assert.rejects(
    open(
      {
        ...box,
        data: (box.data.startsWith("A") ? "B" : "A") + box.data.substring(1),
      },
      secret,
      "vault",
    ),
  );
  assert.throws(() => validate({ ...box, v: 0 }, "vault"));
  assert.throws(() =>
    entries([{ site: "file:///secret", user: "u", password: "p" }]),
  );
  await assert.rejects(derive("curta"));
});
