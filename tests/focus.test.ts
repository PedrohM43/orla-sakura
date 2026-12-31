import assert from "node:assert/strict";
import test from "node:test";
import {
  bindSound,
  chooseFocus,
  clearSound,
  focusAvailable,
  focusWidth,
  pageName,
  setSource,
  type FocusChoice,
} from "../core/focus";
import { arrange, iconWidth } from "../core/pane-layout";
import { defaults, changesPolicy } from "../core/settings";
import { windowMenuPlan } from "../core/window-menu";
import type { RailState } from "../core/pane-api";

test("a aparência padrão não altera a privacidade nem reduz a barra sem escolha", () => {
  assert.equal(defaults.smartFocus, true);
  assert.equal(defaults.slimRail, false);
  assert.equal(iconWidth(), 46);
  assert.equal(iconWidth(true), 34);
  assert.equal(changesPolicy({}, { slimRail: true, smartFocus: false }), false);
});
test("o seletor só mostra destinos reais e não expõe o endereço ou título", () => {
  assert.equal(
    pageName("https://www.youtube.com/watch?feature=test"),
    "YouTube",
  );
  assert.equal(pageName("https://m.twitch.tv/channel"), "Twitch");
  assert.equal(pageName("https://example.com/?url=youtube.com"), "Página");
  assert.equal(pageName("https://notyoutube.com"), "Página");
  assert.equal(pageName("chrome://newtab/"), "Orla");
  assert.ok(!focusAvailable("app", true, false));
  assert.ok(!focusAvailable("player", false, true));
  assert.ok(!focusAvailable("page", false, false));
  assert.ok(!focusAvailable("unexpected", true, true));
  assert.ok(focusAvailable("app", false, true));
  assert.ok(focusAvailable("player", true, false));
});
test("som desligado por padrão, sem mudar ao responder no painel, Esc recupera a escolha em Juntos", () => {
  const a: FocusChoice = {};
  chooseFocus(a, "page");
  assert.equal(a.listening, undefined);
  a.followSound = true;
  bindSound(a, 4, "movie");
  chooseFocus(a, "player");
  assert.equal(a.listening, "player");
  chooseFocus(a, "app");
  assert.equal(a.listening, "player");
  chooseFocus(a, "together");
  assert.deepEqual({ ...a }, { followSound: true });
  bindSound(a, 4, "movie");
  setSource(a, "page");
  chooseFocus(a, "player");
  assert.equal(a.listening, "player");
  setSource(a, "silent");
  chooseFocus(a, "page");
  assert.equal(a.listening, "silent");
  chooseFocus(a, "together");
  assert.equal(a.listening, "page");
  bindSound(a, 5, "movie");
  assert.equal(a.listening, undefined);
  setSource(a, "player");
  bindSound(a, 5, "video");
  assert.equal(a.savedSound, undefined);
  clearSound(a);
  assert.deepEqual(a, { followSound: true });
});
const base: RailState = {
  role: "site",
  apps: [],
  hidden: false,
  side: "left",
  openSide: "right",
  showRail: true,
  showPanel: true,
  drawer: "app",
  resting: [],
  pair: false,
  pinned: true,
  width: 570,
  tone: "garoa",
  autoTone: true,
};
test("as quatro divisões respeitam a borda dos sites sem substituir a largura salva", () => {
  assert.ok(focusWidth("page", 1400, 350, true) < 350);
  assert.ok(focusWidth("app", 1400, 350, true) > 350);
  assert.ok(
    focusWidth("player", 1400, 350, true) > focusWidth("app", 1400, 350, true),
  );
  for (const slimRail of [true, false])
    for (const side of ["left", "right"] as const)
      for (const openSide of ["left", "right"] as const)
        for (const pinned of [true, false])
          for (const view of [330, 660, 1024, 1280, 1920, 2560]) {
            const s = { ...base, slimRail, side, openSide, pinned };
            const start = arrange(view, s);
            for (const mode of ["together", "page", "player", "app"] as const) {
              const b = arrange(view, { ...s, focus: { mode } });
              assert.ok(b.inset <= view && b.width >= 0);
              assert.equal(b[side], b.inset);
              assert.equal(
                b.offset,
                side === openSide ? 0 : iconWidth(slimRail),
              );
              assert.equal(b.railOffset, side === openSide ? b.width : 0);
              assert.equal(b.occupied, b.width + iconWidth(slimRail));
              if (mode === "together") assert.deepEqual(b, start);
              else {
                assert.equal(b.inline, true);
                assert.equal(b.inset, b.occupied);
                assert.ok(view - b.inset >= 84);
              }
            }
            assert.equal(s.width, 570);
            assert.deepEqual(arrange(view, s), start);
          }
});
test("o menu fino nativo e o conteúdo usam os mesmos pixels com zoom e escala", () => {
  for (const zoom of [0.8, 1, 1.1, 1.25, 1.5])
    for (const dpi of [1, 1.25, 1.5])
      for (const side of ["left", "right"] as const) {
        const scale = zoom * dpi;
        const f = {
          ...base,
          side,
          openSide: side,
          slimRail: true,
          focus: {
            mode: "page" as const,
            player: false,
            page: "Página",
            app: "Caderno",
            canFollow: false,
            follow: false,
          },
        };
        const menu = windowMenuPlan(
          f,
          { width: 1500, height: 900, scale, scrollbar: 0, suspended: false },
          zoom,
        )!;
        assert.equal(menu.box.w, Math.round(34 * dpi));
        const lay = arrange(1500, { ...f, menuWidth: menu.box.w / scale });
        assert.ok(
          Math.abs(
            (side === "left"
              ? menu.box.x
              : menu.box.vw - menu.box.x - menu.box.w) -
              lay.railOffset * scale,
          ) <= 1,
        );
        assert.equal(
          menu.box.w,
          Math.round(lay.inset * scale) - Math.round(lay.width * scale),
        );
      }
});
