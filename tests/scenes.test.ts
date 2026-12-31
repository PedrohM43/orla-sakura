import assert from "node:assert/strict";
import test from "node:test";
import {
  applyScene,
  beginScenes,
  leaveScenes,
  sceneList,
  initialScenes,
  customName,
  sameLayout,
  sceneLimit,
  sceneKey,
  type SceneWindow,
} from "../core/scene-presets";
import {
  normalizeRail,
  editRail,
  railIcons,
  railPlanKey,
  maxFolders,
  type RailPlan,
} from "../core/rail-plan";
import { arrange, clampRail, iconWidth } from "../core/pane-layout";
import { clampPanelWidth } from "../core/settings";

const ids = ["instagram", "whatsapp", "muse", "discord", "telegram"];
const apps = ids.map((id) => ({ id, name: id, host: "" }));
const defaults = initialScenes(
  { railSide: "left", openSide: "right", panelWidth: 386 },
  ids,
);
test("Cenas acompanham o Espaço e respeitam os apps disponíveis", () => {
  const [chat, work, cinema] = defaults;
  assert.equal(chat.app, "whatsapp");
  assert.ok(work.notebook && work.muted && !work.app);
  assert.ok(cinema.stage && !cinema.muted && !cinema.app && !cinema.notebook);
  const first = (list: string[]) =>
    initialScenes(
      { railSide: "right", openSide: "left", panelWidth: 444 },
      list,
    )[0];
  assert.equal(first(["telegram"]).app, "telegram");
  assert.equal(first([]).app, undefined);
  assert.equal(first(ids).width, 444);
  assert.equal(first(ids).side, "right");
  assert.notEqual(sceneKey("personal"), sceneKey("work"));
  assert.notEqual(railPlanKey("personal"), railPlanKey("work"));
});
test("Ao sair, recupera a divisão, o foco e o som anteriores sem trocar de aba", () => {
  const original: SceneWindow = {
    side: "right",
    openSide: "left",
    app: "muse",
    drawer: "app",
    hidden: false,
    focus: "app",
    listening: "page",
    soundPage: 9,
    soundPlayer: "movie1",
    followSound: true,
    savedSound: "silent",
  };
  const ws = structuredClone(original);
  beginScenes(ws, "work");
  applyScene(ws, defaults[0], 9, "movie1");
  assert.equal(ws.app, "whatsapp");
  beginScenes(ws, "work");
  applyScene(ws, defaults[1], 9, "movie1");
  assert.equal(ws.drawer, "notebook");
  assert.equal(ws.app, undefined);
  assert.equal(ws.focus, undefined);
  assert.equal(ws.sceneRun?.muted, true);
  applyScene(ws, defaults[2], 9, "movie1");
  assert.equal(ws.drawer, null);
  assert.equal(ws.sceneRun?.player, "movie1");
  assert.equal(ws.sceneRun?.tab, 9);
  leaveScenes(ws);
  leaveScenes(ws);
  assert.deepEqual(ws, original);
});
test("O layout persistido ignora credenciais, endereços, conteúdo e referências de execução", () => {
  const row = {
    ...defaults[0],
    id: "view-1",
    name: " Leitura   à noite ",
    url: "https://invalid.test",
    dialog: "segredo",
    player: "id",
    tab: 5,
    width: 8000,
    app: "https://invalid.test",
    muted: 1,
    notes: ["privado"],
  };
  const rows = sceneList(
    [
      null,
      {},
      row,
      { ...row, id: "view-2" },
      { ...row, id: "bad" },
      { ...row, id: "view-3", name: "\u202eab" },
      defaults[0],
      { ...defaults[1], side: "inválido" },
    ],
    defaults,
  );
  assert.deepEqual(rows.slice(0, 3), defaults);
  assert.equal(rows.length, 4);
  const custom = rows.at(-1)!;
  assert.equal(custom.name, "Leitura à noite");
  assert.equal(custom.app, undefined);
  assert.equal(custom.muted, false);
  assert.equal(custom.width, clampPanelWidth(8000));
  assert.ok(!/invalid|segredo|player|tab|privado/.test(JSON.stringify(rows)));
  assert.ok(sameLayout(defaults[0], { ...defaults[0], name: "Outro" }));
  assert.ok(!sameLayout(defaults[0], { ...defaults[0], stage: false }));
  assert.throws(() => customName(rows, "LEITURA À NOITE"));
  assert.throws(() => customName(rows, "A".repeat(27)));
  assert.throws(() => customName(rows, "\n"));
  assert.equal(customName(rows, "  Estudo  "), "Estudo");
  const excess = Array.from({ length: 22 }, (_, i) => ({
    ...defaults[2],
    name: "N" + i,
    id: "view-" + i,
  }));
  const max = sceneList(excess, defaults);
  assert.equal(max.length, sceneLimit);
  assert.throws(() => customName(max, "Nextra"));
});
test("Pastas não duplicam apps ao arrastar, atribuir, mover ou desfazer", () => {
  let p = editRail(null, ids, { op: "create", name: "Redes" });
  const folder = p.order[0];
  p = editRail(p, ids, { op: "drop", id: "instagram", onto: folder });
  p = editRail(p, ids, { op: "assign", id: "whatsapp", folder });
  p = editRail(p, ids, { op: "move", id: "whatsapp", delta: -1 });
  assert.deepEqual(p.folders[0].items, ["whatsapp", "instagram"]);
  assert.equal(railIcons({ apps, railPlan: p }).length, 4);
  assert.equal(railIcons({ apps, railPlan: p, expanded: folder }).length, 6);
  const original = structuredClone(p);
  assert.throws(() =>
    editRail(p, ids, { op: "drop", id: folder, onto: "instagram" }),
  );
  assert.throws(() =>
    editRail(p, ids, { op: "rename", id: folder, name: "\n" }),
  );
  assert.throws(() =>
    editRail(p, ids, { op: "drop", id: "missing", onto: "muse" }),
  );
  assert.deepEqual(p, original);
  p = editRail(p, ids, { op: "dissolve", id: folder });
  assert.deepEqual(p.order, [
    "whatsapp",
    "instagram",
    "muse",
    "discord",
    "telegram",
  ]);
  assert.deepEqual(p.folders, []);
  assert.deepEqual(editRail(p, ids, { op: "reset" }), {
    order: ids,
    folders: [],
  });
});
test("Atalhos removidos, catálogo novo e dados incompletos são conciliados", () => {
  const broken = {
    order: ["muse", "muse", "instagram", "deleted", "folder-a"],
    folders: [
      {
        id: "folder-a",
        name: "Rede",
        items: ["deleted", "whatsapp", "whatsapp", "instagram"],
      },
      {
        id: "folder-b",
        name: "Pessoal",
        items: ["whatsapp", "discord", "folder-a"],
      },
      { id: "folder-a", name: "Outra", items: ["muse"] },
      null,
    ],
  };
  const plan = normalizeRail(broken, ids);
  assert.deepEqual(plan.order, ["muse", "folder-a", "telegram", "folder-b"]);
  assert.deepEqual(
    plan.folders.map((f) => f.items),
    [["whatsapp", "instagram"], ["discord"]],
  );
  assert.deepEqual(normalizeRail(plan, ids), plan);
  const more = normalizeRail(plan, ids.slice(1).concat("novo"));
  assert.deepEqual(more.folders[0].items, ["whatsapp"]);
  assert.equal(more.order.at(-1), "novo");
});
test("Uma sequência longa de operações conserva cada atalho exatamente uma vez", () => {
  let plan: RailPlan = normalizeRail(null, ids);
  for (let i = 0; i < maxFolders; i++)
    plan = editRail(plan, ids, { op: "create", name: "Grupo " + i });
  assert.throws(() => editRail(plan, ids, { op: "create", name: "Extra" }));
  for (let n = 0; n < 280; n++) {
    const id = ids[n % ids.length],
      onto =
        n % 4 === 0
          ? ids[(n + 1) % ids.length]
          : plan.folders[n % maxFolders].id;
    plan = editRail(plan, ids, { op: "drop", id, onto });
    if (n % 7 === 0)
      plan = editRail(plan, ids, { op: "assign", id, folder: "" });
    const list = railIcons({ apps, railPlan: plan }, true)
      .filter((a) => !a.folder)
      .map((a) => a.id)
      .sort();
    assert.deepEqual(list, [...ids].sort());
    assert.deepEqual(normalizeRail(plan, ids), plan);
  }
});
test("A largura respeita perfis antigos, o zoom e a reserva de espaço nas duas bordas", () => {
  assert.equal(clampRail(null), 46);
  assert.equal(clampRail(NaN), 46);
  assert.equal(clampRail(9), 32);
  assert.equal(clampRail(46.6), 47);
  assert.equal(clampRail(110), 72);
  assert.equal(iconWidth(true, 46), 34);
  for (const side of ["left", "right"] as const)
    for (const openSide of ["left", "right"] as const)
      for (const zoom of [0.8, 1, 1.25, 2])
        for (const railPx of [32, 34, 45, 46, 58, 72])
          for (const view of [216, 720, 1440]) {
            const menuWidth = Math.round(railPx * zoom) / zoom;
            const s = {
              side,
              openSide,
              railPx,
              menuWidth,
              width: 540,
              pinned: false,
              showRail: true,
              showPanel: true,
              drawer: "notebook",
              stage: true,
              hidden: false,
              player: { floating: false },
            };
            const a = arrange(view, s);
            assert.equal(a.inset, menuWidth + a.width);
            assert.equal(a.occupied, a.inset);
            assert.ok(a.inset <= view - 84);
            assert.equal(a[side], a.inset);
            assert.equal(a.railOffset, side === openSide ? a.width : 0);
            assert.equal(
              arrange(view, { ...s, drawer: null }).inset,
              menuWidth,
            );
            assert.equal(arrange(view, { ...s, hidden: true }).inset, 0);
          }
});
