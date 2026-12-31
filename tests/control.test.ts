import { test } from "node:test";
import assert from "node:assert/strict";
import { policyFor, protectedTab } from "../core/resource-control";
import { windowUsage, tileUsage, measureTotal } from "../core/processes";
import { defaults, canSleep } from "../core/settings";
import {
  defaultsForSpaces,
  arrangement,
  arrangeSpace,
  modeOf,
  sanitizeSpaces,
  hasSavedLayout,
  swapPlaces,
} from "../core/spaces";

test("troca assimétrica preserva a identidade e o instantâneo de cada página", () => {
  const space = defaultsForSpaces().list[3];
  assert.equal(space.mode, "gaming");
  assert.equal(space.layout, 3);
  space.saved = arrangement(space);
  assert(hasSavedLayout(space));
  swapPlaces(space, 0, 2);
  assert.deepEqual(space.order, [2, 1, 0, 3]);
  assert(!hasSavedLayout(space));
  assert.throws(() => swapPlaces(space, 2, 3));
  space.slots[0] = { type: "site", url: "https://video.orla.test/" };
  space.mode = "saving";
  space.name = "Pausa";
  space.tabs = ["https://orla.test/"];
  arrangeSpace(space, 1);
  Object.assign(space, arrangement(space.saved));
  assert(hasSavedLayout(space));
  assert.equal(space.layout, 3);
  assert.equal(space.slots[0].type, "live");
  assert.equal(space.mode, "saving");
  assert.equal(space.name, "Pausa");
  assert.equal(space.tabs.length, 1);
});

test("o layout de referência valida as URLs e não guarda credenciais nem o estado de navegação", () => {
  const s = defaultsForSpaces().list[1];
  const bad = {
    ...s,
    slots: [
      { type: "site", url: "https://a.test/#codigo" },
      { type: "site", url: "https://b.test/" },
      { type: "site", url: "https://b.test/" },
      { type: "site", url: "https://user@example.org" },
    ],
    saved: s,
    order: [4, 1],
    mode: "intruso",
  };
  const result = sanitizeSpaces({
    list: [{ ...s, mode: "desconhecido", saved: bad }],
  }).list[0];
  assert.equal(result.mode, "standard");
  assert.deepEqual(
    result.saved?.slots.map((v) => v.type),
    ["empty", "site", "empty", "empty"],
  );
  assert.deepEqual(result.saved?.order, [0, 1, 2, 3]);
  assert.deepEqual(Object.keys(result.saved!).sort(), [
    "layout",
    "order",
    "slots",
    "x",
    "y",
  ]);
  assert.equal(
    sanitizeSpaces({ list: [{ ...s, layout: 4, mode: undefined }] }).list[0]
      .layout,
    4,
  );
});

test("Gaming e Economia respeitam a suspensão desativada e não alteram a configuração global", () => {
  const p = { ...defaults, sleep: 30 };
  assert.equal(policyFor(p, "saving").sleep, 5);
  assert.equal(policyFor(p, "gaming").sleep, 2);
  assert.equal(p.sleep, 30);
  assert.equal(modeOf(true), "gaming");
  assert.equal(modeOf(false), "standard");
  const t = {
    lastAccessed: 500,
    status: "complete" as chrome.tabs.TabStatus,
    url: "https://example.org/",
  };
  for (const mode of ["gaming", "saving", "standard"] as const) {
    const off = policyFor({ ...p, sleep: 0 }, mode);
    assert(!canSleep(t, off, 3_600_000, true));
    assert(
      !canSleep({ ...t, pinned: true }, policyFor(p, mode), 3_600_000, true),
    );
    assert(
      !canSleep({ ...t, audible: true }, policyFor(p, mode), 3_600_000, true),
    );
  }
  assert(canSleep(t, policyFor(p, "gaming"), 150000));
  assert(!canSleep(t, policyFor(p, "saving"), 150000));
  assert(canSleep(t, policyFor(p, "saving"), 325000));
  assert(!canSleep(t, p, 325000));
  assert(protectedTab({ "busy:41:7": true }, 41));
  assert(protectedTab({ "player-owner:41": false }, 41));
  const state = { "orla.spaceReturn:7": { board: 17, origin: 41 } };
  assert(protectedTab(state, 41, 7));
  assert(!protectedTab(state, 42, 7));
  assert(!protectedTab(state, 41, 9));
  assert(!protectedTab({ "busy:411:8": true, "busy:41:0": false }, 41));
});

test("contadores por janela omitem processos externos e não duplicam renderizadores compartilhados", () => {
  const sample = (id: number, ...tabs: number[]) => ({
    id,
    type: "renderer",
    tasks: tabs.map((tabId) => ({ tabId })),
    privateMemory: id * 100,
    network: id,
    cpu: id / 10,
  });
  const rows = windowUsage(
    {
      first: sample(1, 11),
      second: sample(2, 12),
      dup: sample(1, 11),
      shared: sample(3, 11, 12),
      outside: sample(4, 99),
      mixed: sample(5, 11, 99),
      unknown: { ...sample(6), tasks: [{}] },
      browser: { ...sample(7, 12), type: "browser" },
    },
    new Set([11, 12]),
  );
  assert.equal(rows.length, 3);
  assert.equal(measureTotal(rows, "ram"), 600);
  assert.equal(measureTotal(rows, "network"), 6);
  assert.equal(rows.find((r) => r.tabId === undefined)?.ram, 300);
  assert.equal(measureTotal([], "cpu"), undefined);
  assert.equal(measureTotal([{ cpu: 3 }, {}], "cpu"), undefined);
  assert.equal(measureTotal([{ cpu: -1 }], "cpu"), undefined);
  assert.equal(measureTotal([{ cpu: 0 }], "cpu"), 0);
});
test("o painel agrupa processos válidos sem inventar CPU ou rede ausentes", () => {
  const id = "space-work-1";
  const data = tileUsage([
    { id, ram: 15, cpu: 1 },
    { id, ram: 20, cpu: null },
    { id: "bad", ram: 111 },
    { id, ram: -1 },
    { id: "space-a-4", ram: 1 },
  ]);
  assert.deepEqual(data, [{ id, ram: 35, cpu: undefined }]);
  assert.equal(measureTotal(data, "network"), undefined);
  assert.deepEqual(tileUsage(null), []);
});
