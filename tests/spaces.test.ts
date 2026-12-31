import { test } from "node:test";
import assert from "node:assert/strict";
import {
  arrangeSpace,
  arrangement,
  assignSlot,
  configureSites,
  defaultsForSpaces,
  maxSpaces,
  modeOrder,
  newSpace,
  ratio,
  sanitizeSpaces,
  siteAddress,
  visibleApps,
} from "../core/spaces";
test("Início e os modos clássicos começam sem sites obrigatórios nem estados compartilhados", () => {
  const a = defaultsForSpaces(),
    b = defaultsForSpaces();
  assert.deepEqual(
    a.list.map((s) => s.layout),
    [1, 3, 2, 3, 3, 3],
  );
  assert.equal(a.recent, "personal");
  assert(a.list.slice(0, 4).every((s) => s.slots.every((v) => !v.url)));
  assignSlot(a.list[3], 0, { type: "site", url: "www.example.org" });
  assert.equal(a.list[3].slots[0].url, "https://www.example.org/");
  assert.equal(b.list[3].slots[0].type, "live");
  assert.throws(() =>
    assignSlot(a.list[3], 1, { type: "site", url: "https://www.example.org" }),
  );
  assert.throws(() => assignSlot(a.list[3], 4, { type: "home" }));
});
test("não registra protocolos internos, credenciais ou parâmetros de autenticação", () => {
  for (const raw of [
    "",
    "http://example.org",
    "file:///dev/null",
    "chrome://settings",
    "javascript:alert(1)",
    "https://login:password@example.org",
    "https://example.org/auth?code=abc",
    "example.org/#token",
    "https://examp\u202ele.com",
    "about:blank",
    "https://exa\\mple.com",
  ])
    assert.throws(() => siteAddress(raw), raw);
  assert.equal(
    siteAddress("https://example.com/trabalho"),
    "https://example.com/trabalho",
  );
});
test("recupera dados incompletos mantendo o layout e só endereços válidos", () => {
  const data = defaultsForSpaces(),
    s = data.list[0];
  s.order = [1, 1, 1, 8];
  s.x = -1;
  s.y = Infinity;
  s.apps = ["muse", "muse", "../foo"];
  s.slots[1] = { type: "site", url: "https://example.org?secret" };
  data.list.push(s);
  const result = sanitizeSpaces(data);
  assert.equal(result.list.length, 6);
  assert.deepEqual(result.list[0].order, [0, 1, 2, 3]);
  assert.equal(result.list[0].x, 30);
  assert.equal(result.list[0].y, 50);
  assert.equal(result.list[0].slots[1].type, "empty");
  assert.deepEqual(result.list[0].apps, ["muse"]);
  assert.deepEqual(sanitizeSpaces(null), defaultsForSpaces());
});
test("alternar layouts preserva os quatro lugares e o tema", () => {
  const s = newSpace("Equipe");
  s.scene = 7;
  arrangeSpace(s, 4);
  arrangeSpace(s, 1, 3);
  arrangeSpace(s, 2);
  assert.deepEqual(s.order, [3, 1, 2, 0]);
  assert.equal(s.scene, 7);
  assert.equal(ratio(92), 70);
  assert.throws(() => newSpace("   "));
  assert.throws(() => newSpace("A".repeat(33)));
});
test("cinco modos, incluindo as duas grades com endereços públicos", () => {
  const { list } = defaultsForSpaces();
  assert.deepEqual(
    modeOrder.map((id) => list.find((s) => s.id === id)?.name),
    ["Conversa", "Trabalho", "Cinema", "Gaming", "Estudos"],
  );
  assert.equal(list[3].mode, "gaming");
  assert.equal(list[2].mode, "saving");
  for (const [i, hosts] of [
    [4, ["web.whatsapp.com", "www.instagram.com", "discord.com"]],
    [5, ["www.netflix.com", "www.primevideo.com", "www.crunchyroll.com"]],
  ] as const) {
    const space = list[i];
    assert.deepEqual(
      space.slots.slice(0, 3).map((s) => new URL(s.url!).host),
      hosts,
    );
    assert.equal(space.tabs, undefined);
    assert.equal(space.restoreTabs, undefined);
  }
});
test("0.8.0 completa mantém oito espaços, nomes em conflito, ordem, preferências e layout salvo", () => {
  const previous = defaultsForSpaces().list.slice(0, 4);
  previous[1].saved = arrangement(previous[1]);
  previous[2].mode = "standard";
  previous[3].name = "Clã";
  const custom = [
    "Cinema",
    "Conversa",
    "Cinema · Orla",
    "QA",
    "Pesquisa",
    "Casa",
    "Notícias",
    "Leitura",
  ].map(newSpace);
  custom[1].tabs = ["https://example.com/"];
  custom[1].restoreTabs = true;
  const list = [...previous, ...custom];
  const source = { list, recent: custom[2].id };
  const merged = sanitizeSpaces(source);
  assert.equal(merged.list.length, maxSpaces);
  assert.deepEqual(merged.list.slice(0, 12), list);
  assert.equal(merged.recent, source.recent);
  assert.equal(new Set(merged.list.map((s) => s.name)).size, maxSpaces);
  assert.deepEqual(sanitizeSpaces(merged), merged);
});
test("alterar sites mantém a identidade de cada página ainda usada e respeita o limite", () => {
  const s = defaultsForSpaces().list[5];
  const [netflix, prime, anime] = s.slots.map((v) => v.url!);
  configureSites(s, [anime, netflix, "example.org"]);
  assert.deepEqual(s.order, [2, 0, 1, 3]);
  assert.equal(s.slots[1].url, "https://example.org/");
  configureSites(s, [netflix]);
  assert.equal(s.layout, 1);
  assert.equal(s.slots.filter((v) => v.url).length, 1);
  configureSites(s, [anime, netflix, prime, "example.net"]);
  assert.equal(s.layout, 4);
  assert.equal(new Set(s.order).size, 4);
  const before = structuredClone(s);
  for (const values of [
    [],
    ["example.org", "https://example.org/"],
    ["http://example.org"],
    ["https://example.org/user?id=42"],
    [netflix, prime, anime, "example.com", "example.net"],
  ]) {
    assert.throws(() => configureSites(s, values));
    assert.deepEqual(s, before);
  }
  assert.throws(() => configureSites(defaultsForSpaces().list[1], [netflix]));
});
test("a seleção de apps respeita a ordem e os ícones removidos", () => {
  const all = [{ id: "a" }, { id: "b" }, { id: "c" }];
  assert.deepEqual(visibleApps(all, ["c", "d", "b"]), [all[2], all[1]]);
  assert.deepEqual(visibleApps(all, []), []);
  assert.equal(visibleApps(all), all);
});

import { windowAddresses } from "../core/space-tabs";
import { maxSpaceTabs, savedAddresses } from "../core/spaces";
test("reservas são limitadas, deduplicadas e sem dados transitórios", () => {
  const addresses = savedAddresses([
    null,
    false,
    "http://example.org",
    "https://example.org/#session",
    "example.org",
    "https://example.org/",
    ...Array.from({ length: 99 }, (_, i) => "https://example.org/p" + i),
  ]);
  assert.equal(addresses.length, maxSpaceTabs);
  assert.deepEqual(addresses.slice(0, 2), [
    "https://example.org/",
    "https://example.org/p0",
  ]);
  const s = defaultsForSpaces();
  s.list[0].tabs = ["https://example.org/#user"];
  s.list[0].restoreTabs = true;
  assert.equal(sanitizeSpaces(s).list[0].restoreTabs, undefined);
});
test("a lista de abas filtra a janela, as guias privadas e as navegações em trânsito", () => {
  const url = "https://example.org/",
    base = { url, windowId: 1, id: 1, incognito: false };
  const found = windowAddresses(
    [
      { ...base, incognito: true },
      { ...base, windowId: 3, id: 2 },
      { ...base, pendingUrl: "https://example.org/?code=x" },
      { ...base, id: 5 },
      { ...base, id: 6 },
    ],
    1,
  );
  assert.deepEqual([...found], [[url, 5]]);
});
