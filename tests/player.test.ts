import test from "node:test";
import assert from "node:assert/strict";
import {
  corners,
  frameSize,
  playerPreferences,
  stamp,
} from "../core/player-api";
import { timeCode, chapterList } from "../core/player-chapters";
import { arrange, floatingMovie, readingLayout } from "../core/pane-layout";
import { defaults } from "../core/settings";

test("perfis antigos recebem o player minimalista sem listas extras", () => {
  const base = { minimal: true, tabs: false, chapters: false };
  assert.deepEqual(defaults.player, base);
  assert.deepEqual(playerPreferences(), base);
  assert.deepEqual(playerPreferences({ chapters: true }), {
    ...base,
    chapters: true,
  });
  assert.deepEqual(playerPreferences({ tabs: true, minimal: false }), {
    ...base,
    minimal: false,
    tabs: true,
  });
  assert.equal(
    playerPreferences({ tabs: 1 as unknown as boolean }).tabs,
    false,
  );
});

test("a imagem mantém a proporção sem ampliar a fonte", () => {
  assert.deepEqual(frameSize(1920, 1080, 4096), { w: 960, h: 540 });
  assert.deepEqual(frameSize(1080, 1920, 900), { w: 338, h: 600 });
  assert.deepEqual(frameSize(200, 100, 300), { w: 200, h: 100 });
  assert.deepEqual(frameSize(3840, 2160, 320), { w: 320, h: 180 });
  assert.equal(frameSize(0, 80, 800), undefined);
});

test("os capítulos permitem minutos longos e horas, sem tempos duplicados ou fora do vídeo", () => {
  assert.equal(timeCode(" 1:02:03 "), 3723);
  assert.equal(timeCode("61:12"), 3672);
  assert.equal(timeCode("3:60"), undefined);
  assert.equal(timeCode("1:68:00"), undefined);
  assert.equal(stamp(-20), "0:00");
  assert.equal(stamp(120.4), "2:00");
  assert.equal(stamp(3723.7), "1:02:03");
  assert.deepEqual(
    chapterList(
      [
        { label: " Último trecho ", at: 65 },
        { label: "Abertura", at: 0 },
        { label: "Repetido", at: 0 },
        { label: "Fora", at: 70 },
        { label: "Vazio", at: -1 },
        { label: "  ", at: 22 },
      ],
      70,
    ),
    [
      { label: "Abertura", at: 0 },
      { label: "Último trecho", at: 65 },
    ],
  );
});

const pane = {
  side: "left",
  openSide: "right",
  width: 350,
  showRail: true,
  showPanel: true,
  pinned: false,
  drawer: null,
  hidden: false,
  player: { floating: false },
} as const;

test("o vídeo encaixado reserva espaço e compartilha uma única coluna com os apps", () => {
  const normal = arrange(1280, pane);
  assert.equal(normal.left, 396);
  assert.equal(normal.right, 0);
  assert.equal(normal.inline, true);
  assert.equal(normal.offset, 46);
  assert.equal(
    arrange(1280, { ...pane, drawer: "app", pinned: true }).left,
    normal.left,
  );
  assert.equal(arrange(1280, { ...pane, drawer: "app" }).left, 46);
  const opposite = arrange(1280, { ...pane, side: "right" });
  assert.equal(opposite.right, normal.left);
  assert.equal(opposite.railOffset, 350);
  assert.equal(opposite.offset, 0);
  assert.equal(arrange(1280, { ...pane, hidden: true }).occupied, 0);
});

test("o player adapta a coluna a páginas largas e sobe em janelas estreitas", () => {
  for (const side of ["left", "right"] as const) {
    const s = { ...pane, side, width: 640 };
    const wide = readingLayout(1440, 900, s, 1100);
    assert.equal(wide.width, 294);
    assert.equal(wide[side], 340);
    const compact = readingLayout(720, 680, s);
    assert.equal(compact[side], 46);
    assert.equal(compact.width, 674);
    assert.ok(compact.stacked);
    assert.ok(
      !readingLayout(720, 680, { ...s, drawer: "app", pinned: true }).stacked,
    );
    assert.ok(
      !readingLayout(720, 680, { ...s, player: { floating: true } }).stacked,
    );
    assert.ok(!readingLayout(720, 480, s).stacked);
  }
});

test("o player flutuante respeita as duas bordas e os quatro cantos, inclusive com WebView2", () => {
  for (const side of ["left", "right"] as const)
    for (const corner of corners) {
      for (const width of [680, 1024, 1920])
        for (const large of [false, true]) {
          const layout = arrange(width, {
            ...pane,
            side,
            drawer: "app",
            player: { floating: true },
          });
          assert.equal(layout.inset, 46);
          assert.equal(layout.floating, true);
          const box = floatingMovie(width, 780, side, layout.occupied, {
            large,
            corner,
          });
          assert.ok(box.width > 0);
          assert.ok(box.left >= (side === "left" ? layout.occupied : 0));
          assert.ok(
            box.left + box.width <=
              width - (side === "right" ? layout.occupied : 0),
          );
          assert.equal(box.top === "auto", corner.startsWith("b"));
          assert.equal(box.bottom === "auto", corner.startsWith("t"));
        }
    }
  const small = arrange(470, {
    ...pane,
    drawer: "app",
    player: { floating: true },
  });
  assert.equal(small.floating, false);
  assert.equal(small.width, 350);
});
