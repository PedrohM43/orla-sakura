import test from "node:test";
import assert from "node:assert/strict";
import { menuTransition, windowMenuPlan } from "../core/window-menu";
import { arrange } from "../core/pane-layout";
import { menuBase } from "../core/atmosphere";
import type { RailState } from "../core/pane-api";
const app = { id: "custom-tool", name: "Caderno", host: "meu.orla.test" };
const state: RailState = {
  role: "site",
  hidden: false,
  apps: [app],
  side: "left",
  openSide: "right",
  showRail: true,
  showPanel: true,
  drawer: null,
  resting: [],
  pair: false,
  pinned: true,
  width: 350,
  tone: "garoa",
  autoTone: true,
};
const size = {
  width: 1440,
  height: 900,
  scale: 1,
  scrollbar: 0,
  suspended: false,
};
test("o escudo aciona o mesmo painel integrado com o menu dos dois lados", () => {
  for (const side of ["left", "right"] as const) {
    const plan = windowMenuPlan({ ...state, side, drawer: "shield" }, size, 1)!;
    const i = plan.buttons.findIndex((b) => b.icon === "shield");
    assert(i >= 0);
    assert.equal(plan.buttons[i].label, "Bloqueador de anúncios");
    assert.equal(plan.buttons[i].active, true);
    assert.deepEqual(plan.actions[i], { type: "shield" });
    assert.equal(plan.buttons.filter((b) => b.icon === "shield").length, 1);
  }
});
test("mantém a barra durante a abertura, sem cobrir páginas internas protegidas", () => {
  for (const url of [
    "about:blank",
    "about:blank#nova",
    "chrome://newtab/",
    "chrome://new-tab-page/",
    "chrome://new-tab-page-third-party/",
  ])
    assert.equal(menuTransition(url), true, url);
  for (const url of [
    "chrome://settings/",
    "chrome://extensions/",
    "chrome://newtab-outro/",
    "about:srcdoc",
    "chrome-extension://exemplo/index.html",
    "file:///pagina.html",
    "data:text/html,exemplo",
  ])
    assert.equal(menuTransition(url), false, url);
});
test("o Windows mantém a largura ao alternar páginas com zoom diferente", () => {
  for (const zoom of [0.5, 0.8, 1, 1.1, 1.25, 1.5, 2, 3]) {
    for (const dpi of [1, 1.25, 1.5, 2]) {
      const v = {
        ...size,
        width: size.width / zoom,
        height: size.height / zoom,
        scale: zoom * dpi,
      };
      const plan = windowMenuPlan(state, v, zoom)!;
      assert.equal(plan.box.w, Math.round(46 * dpi));
      assert.equal(plan.box.vw, Math.round(1440 * dpi));
      assert.equal(plan.box.x, 0);
      assert.equal(plan.base, "#100b18");
      const layout = arrange(v.width, { ...state, menuWidth: plan.width });
      assert.equal(Math.round(layout.left * v.scale), plan.box.w);
      assert.equal(layout.right, 0);
    }
  }
});
test("a barra acompanha o lado, a posição do app e a opção sobrepor", () => {
  for (const side of ["left", "right"] as const)
    for (const openSide of ["left", "right"] as const)
      for (const pinned of [true, false]) {
        const withPanel = {
          ...state,
          side,
          openSide,
          pinned,
          drawer: "app" as const,
          current: app,
        };
        const plan = windowMenuPlan(withPanel, { ...size, scrollbar: 16 }, 1)!;
        const shift = side === openSide ? 350 : 0;
        assert.equal(
          plan.box.x,
          side === "left" ? shift : 1440 - 16 - shift - 46,
        );
        assert.equal(arrange(1440, withPanel).inset, 46 + (pinned ? 350 : 0));
        assert.deepEqual(
          plan.actions[plan.buttons.findIndex((b) => b.label === "Caderno")],
          { type: "hide" },
        );
        assert.ok(!JSON.stringify(plan.buttons).includes("meu.orla.test"));
      }
});
test("recolher deixa uma alça, tela cheia e dimensões inválidas não cobrem a janela", () => {
  const small = windowMenuPlan({ ...state, hidden: true }, size, 1)!;
  assert.equal(small.box.w, 17);
  assert.deepEqual(small.actions, [{ type: "toggle" }]);
  for (const changes of [
    { height: 0 },
    { scale: NaN },
    { width: -100 },
    { scale: 80 },
    { suspended: true },
    { scrollbar: 120 },
  ])
    assert.equal(windowMenuPlan(state, { ...size, ...changes }, 1), undefined);
  assert.equal(
    windowMenuPlan({ ...state, showRail: false }, size, 1),
    undefined,
  );
  assert.equal(windowMenuPlan({ ...state, role: "off" }, size, 1), undefined);
  assert.equal(menuBase("garoa", true), "#100b18");
  assert.equal(menuBase("garoa", false), "#0d1921");
  assert.equal(menuBase("garoa", true, true), "#000000");
});
