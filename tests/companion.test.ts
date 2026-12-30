import test from "node:test";
import assert from "node:assert/strict";
import {
  assistantSite,
  assistantSites,
  greeting,
  initialCompanion,
  localContext,
  localModel,
  mascots,
  raining,
  readCompanion,
  selectMascot,
  shortName,
  type ChatTurn,
} from "../core/companion";
import { friendLayout, nextWalk, perch } from "../core/companion-layout";
import { socialApps } from "../core/apps";
import type { Forecast } from "../core/atmosphere";

test("Meu Muse começa desligado, com Nox disponível e destinos conhecidos", () => {
  assert.deepEqual(readCompanion({}), initialCompanion);
  assert.equal(initialCompanion.avatar, "nox");
  assert.equal(initialCompanion.name, "Nox");
  assert.equal(initialCompanion.enabled, false);
  assert.equal(readCompanion({ enabled: "true" }).enabled, false);
  assert.equal(readCompanion({ enabled: true }).enabled, true);
  assert.equal(readCompanion({ enabled: true, mode: "off" }).enabled, false);
  assert.ok(initialCompanion.motion && initialCompanion.roam);
  assert.equal(
    readCompanion({ assistant: "https://example.org/?q=abc" }).assistant,
    "muse",
  );
  assert.equal(assistantSite("toString"), undefined);
  assert.equal(assistantSite("ollama"), undefined);
  assert.equal(assistantSite("ai-chatgpt")?.url, "https://chatgpt.com/");
  assert.equal(new Set(assistantSites.map((v) => v.id)).size, 5);
  for (const item of assistantSites) {
    const url = new URL(item.url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.search + url.hash + url.username + url.password, "");
    assert.equal(
      socialApps.some((app) => app.id === item.id),
      item.id === "muse",
    );
  }
});
test("A atualização mantém imagem, apelido, IA e escolhas de privacidade", () => {
  const v1 = {
    name: "Lume",
    assistant: "ai-gemini",
    nickname: "Lua",
    motion: false,
  };
  const old = readCompanion(v1, false);
  assert.equal(old.name, "Nox");
  assert.equal(old.avatar, "nox");
  assert.equal(old.assistant, "ai-gemini");
  assert.equal(old.nickname, "Lua");
  assert.equal(old.motion, false);
  assert.equal(readCompanion({ ...v1, mode: "off" }, true).enabled, false);
  const photo = readCompanion({ ...v1, name: "Pipoca" }, true);
  assert.equal(photo.avatar, "custom");
  assert.equal(photo.name, "Pipoca");
  const saved = selectMascot(photo, "kitsu");
  assert.deepEqual(readCompanion(saved, true), { ...photo, avatar: "kitsu" });
  assert.equal(readCompanion({ avatar: "custom" }, false).avatar, "nox");
  assert.equal(readCompanion({ avatar: "constructor" }).avatar, "nox");
  assert.deepEqual(
    mascots.map((m) => m.name),
    ["Nox", "Lume", "Kitsu", "Sora", "Mochi", "Byte"],
  );
  let p = old;
  for (const { id, name } of mascots) {
    p = selectMascot(p, id);
    assert.equal(p.name, name);
    assert.equal(p.assistant, v1.assistant);
    assert.deepEqual(readCompanion({ ...p, roam: false, enabled: false }), {
      ...p,
      roam: false,
      enabled: false,
    });
  }
});
test("nome e preferências não incluem campos arbitrários nem credenciais", () => {
  assert.equal(shortName("  Céu\nAzul\u202e! "), "Céu Azul !");
  assert.equal(Array.from(shortName("🐱".repeat(32))).length, 24);
  const p = readCompanion({
    name: "  ",
    nickname: " Lua ",
    size: Infinity,
    mode: "anything",
    side: "x",
    key: "secret",
    photo: "http://demo.invalid",
  });
  assert.deepEqual(p, { ...initialCompanion, nickname: "Lua" });
  assert.equal(readCompanion({ size: 900 }).size, 130);
  assert.equal(readCompanion({ size: -200 }).size, 65);
});
test("saudação local e chuva respeitam a hora e a validade da previsão", () => {
  const hour = (h: number) => new Date(2026, 5, 29, h).getTime();
  assert.equal(greeting(hour(5), "Ana"), "Bom dia, Ana!");
  assert.equal(greeting(hour(12), ""), "Boa tarde!");
  assert.equal(greeting(hour(18), "King"), "Boa noite, King!");
  assert.equal(greeting(hour(2), ""), "Boa noite!");
  const past = { updated: hour(5), code: 61, days: [] } as unknown as Forecast;
  assert.ok(raining(past, hour(6)));
  assert.ok(!raining(past, hour(12)));
  assert.ok(!raining({ ...past, code: 1 }, hour(6)));
  assert.ok(!raining(undefined, hour(12)));
});
test("conversa local não inclui campos de ferramentas e limita contexto e tamanho", () => {
  for (const name of ["qwen3-vl:2b", "llama3.2:1b", "org/compact:v2"])
    assert.ok(localModel(name));
  for (const name of [
    "",
    "user\nsecret",
    "../key",
    "mistral:cloud",
    "demo-cloud:9",
    "x".repeat(140),
  ])
    assert.ok(!localModel(name));
  const history = Array.from({ length: 18 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: "turno " + i,
    other: "campo",
  })) as ChatTurn[];
  const turns = localContext(history, "  Oi  ");
  assert.equal(turns.length, 7);
  assert.equal(turns.at(-1)?.content, "Oi");
  assert.deepEqual(turns[0], { role: "user", content: "turno 12" });
  assert.throws(() => localContext([], " ".repeat(60)));
  assert.throws(() => localContext([], "x".repeat(1601)));
  assert.equal(
    localContext(
      [
        { role: "user", content: "a" },
        { role: "assistant", content: "a".repeat(5999) },
      ],
      "b",
    ).length,
    1,
  );
});
test("Mascotes respeitam a busca, o rodapé e as duas margens, inclusive com o painel aberto", () => {
  for (const w of [240, 280, 320, 375, 455, 600, 820, 1030, 1400, 1800]) {
    for (const h of [340, 450, 640, 780, 990]) {
      for (const side of ["left", "center", "right"] as const) {
        for (const mode of ["mini", "friend", "scene"] as const) {
          const after = Math.ceil(h * 0.66),
            footer = h - 64;
          const a = friendLayout(
            { ...initialCompanion, side, mode, size: 130 },
            w,
            h,
            after,
            footer,
            true,
          );
          assert.ok(a.chatLeft >= 9 && a.chatLeft + a.chatWidth <= w - 9);
          if (a.compact) continue;
          assert.ok(
            h - a.bottom - a.size >= after + 8 && h - a.bottom <= footer - 6,
          );
          const x1 = a.x - a.size / 2,
            x2 = a.x + a.size / 2;
          assert.ok(x1 > 0 && x2 < w);
          if (!a.mini)
            assert.ok(
              side === "left"
                ? x2 + 13 + a.bubbleWidth < w
                : x1 - 13 - a.bubbleWidth > 0,
            );
        }
      }
    }
  }
});
test("Passeios mantêm passos, saltos e voos na faixa livre e sempre voltam à origem", () => {
  for (const [w, h] of [
    [320, 660],
    [395, 640],
    [500, 750],
    [900, 675],
    [1350, 700],
    [1920, 980],
    [2560, 1200],
  ]) {
    for (const spring of [true, false]) {
      for (const side of ["left", "center", "right"] as const) {
        const after = h * 0.65,
          footer = h - 57;
        const make = (opts: Partial<typeof initialCompanion>) =>
          friendLayout(
            { ...initialCompanion, side, size: 130, ...opts },
            w,
            h,
            after,
            footer,
            spring,
          );
        for (const opts of [
          { mode: "mini" as const },
          { motion: false },
          { roam: false },
        ]) {
          assert.equal(make(opts).track.walk, false);
        }
        const start = make({});
        if (!start.track.walk) continue;
        for (const m of mascots) {
          let from = start,
            turn = 0;
          for (let i = 0; i < 6; i++) {
            const trip = nextWalk(from, turn, m.id);
            assert.equal(trip.gait, m.gait);
            assert.notEqual(trip.to.x, from.x);
            for (const t of [0, 0.25, 0.5, 0.75, 1]) {
              const a = perch(start.track, from.x + (trip.to.x - from.x) * t);
              assert.ok(h - a.bottom - a.size * 1.09 >= after + 7);
              assert.ok(h - a.bottom <= footer - 6);
              const l = a.x - a.size / 2,
                r = a.x + a.size / 2;
              assert.ok(l >= 15 && r <= w - 15);
              if (!a.mini)
                assert.ok(
                  a.direction === "left"
                    ? r + 19 + a.bubbleWidth < w
                    : l - 19 - a.bubbleWidth > 0,
                );
            }
            turn = trip.turn;
            from = trip.to;
          }
          assert.ok(
            Math.abs(start.x - from.x) <= 1,
            w + " " + side + " " + start.x + " " + from.x,
          );
        }
      }
    }
  }
});
