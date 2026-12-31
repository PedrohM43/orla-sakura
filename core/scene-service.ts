import type { RailState } from "./pane-api";
import type { Settings } from "./settings";
import { profileOrPrivate } from "./session";
import {
  type SceneItem,
  type SceneWindow,
  type SceneAction,
  sceneList,
  sceneKey,
  initialScenes,
  beginScenes,
  leaveScenes,
  applyScene,
  customName,
  builtIn,
  sameLayout,
  sceneHeight,
} from "./scene-presets";

function capture(
  s: RailState,
  ws: SceneWindow,
  id: string,
  name: string,
): SceneItem {
  return {
    id,
    name,
    side: s.side,
    openSide: s.openSide,
    ...(s.current && s.drawer === "app" ? { app: s.current.id } : {}),
    notebook: s.drawer === "notebook",
    width: s.width,
    pinned: s.pinned,
    muted: ws.sceneRun?.muted === true,
    stage: ws.sceneRun?.stage !== false,
  };
}
const eligible = (s: RailState) =>
  s.drawer === null ||
  s.drawer === "notebook" ||
  (s.drawer === "app" && s.apps.some((a) => a.id === s.current?.id));
export function describeScenes(
  s: RailState,
  ws: SceneWindow,
  p: Settings,
  data: unknown,
  tab: chrome.tabs.Tab | undefined,
  site: boolean,
) {
  const run = ws.sceneRun;
  if (
    !run ||
    s.spaceId !== run.space ||
    s.hidden ||
    s.role !== "site" ||
    !s.showPanel
  )
    return;
  const scenes = sceneList(
    data,
    initialScenes(
      p,
      s.apps.map((a) => a.id),
    ),
  );
  const item = scenes.find((x) => x.id === run.active);
  const attached = !!s.player && !s.player.floating;
  const stage = !!(
    item &&
    attached &&
    run.stage !== false &&
    run.tab === tab?.id &&
    run.player === s.player?.id &&
    !s.pair &&
    (s.drawer === null || s.drawer === "app" || s.drawer === "notebook")
  );
  s.stage = stage;
  s.sceneTop = sceneHeight;
  if (stage) {
    delete s.focus;
    s.focusActive = false;
  }
  s.scenes = {
    space: run.space,
    list: scenes.map(({ id, name }) => ({ id, name })),
    active: item?.id,
    appNotice:
      item?.app && !s.apps.some((app) => app.id === item.app)
        ? "O app salvo saiu da barra. Abra outro e salve a cena."
        : undefined,
    changed: !!item && !sameLayout(item, capture(s, ws, item.id, item.name)),
    stage,
    movie: attached && !s.pair,
    muted: !!run.muted,
    canPlay: site && !s.player && !s.pair,
    canListen: site || attached,
    canSave: eligible(s),
  };
}

export async function changeScene(
  a: Exclude<SceneAction, { type: "sceneVideo" }>,
  s: RailState,
  ws: SceneWindow,
  p: Settings,
  tab: chrome.tabs.Tab | undefined,
) {
  const space = s.spaceId;
  if (!space) return;
  if (a.type === "scenes") {
    if (ws.sceneRun) leaveScenes(ws);
    else beginScenes(ws, space);
    return;
  }
  const run = ws.sceneRun;
  if (
    !run ||
    run.space !== space ||
    !tab?.active ||
    !s.scenes ||
    ("space" in a && a.space !== space)
  )
    throw Error("Volte à janela ativa e escolha a cena novamente.");
  if (a.type === "sceneSwap") {
    ws.side = s.side === "left" ? "right" : "left";
    ws.openSide = s.openSide === "left" ? "right" : "left";
    return;
  }
  if (a.type === "sceneStage") {
    if (!run.active || !s.scenes.movie || s.pair) return;
    run.stage = !s.stage;
    run.tab = tab.id;
    run.player = s.player?.id;
    return;
  }
  if (a.type === "sceneSound") {
    if (!run.active || !s.scenes.canListen) return;
    run.tab = tab.id;
    run.player = s.player?.id;
    run.muted = !run.muted;
    return;
  }
  const ids = s.apps.map((x) => x.id);
  const init = initialScenes(p, ids),
    key = sceneKey(space);
  const store = profileOrPrivate();
  await navigator.locks.request("orla-scenes:" + space, async () => {
    const rows = sceneList((await store.get(key))[key], init);
    if (a.type === "selectScene") {
      const item = rows.find((x) => x.id === a.id);
      if (!item) throw Error("Essa cena já foi removida.");
      // A removed shortcut must not strand a saved scene, launch an
      // unrelated service or silently overwrite the saved app choice.
      const available =
        item.app && !ids.includes(item.app)
          ? { ...item, app: undefined }
          : item;
      applyScene(ws, available, tab.id, s.player?.id);
      return;
    }
    if (a.type === "deleteScene") {
      const i = rows.findIndex((x) => x.id === a.id);
      if (i < 0) return;
      if (i < builtIn.length) rows[i] = init[i];
      else rows.splice(i, 1);
      await store.set({ [key]: rows });
      if (run.active === a.id) {
        if (i < builtIn.length) applyScene(ws, rows[i], tab.id, s.player?.id);
        else {
          leaveScenes(ws);
          beginScenes(ws, space);
        }
      }
      return;
    }
    if (a.type !== "saveScene") return;
    if (!eligible(s))
      throw Error("Feche as ferramentas antes de salvar a cena.");
    const prior = rows.find((x) => x.id === run.active);
    if (a.name === undefined && !prior)
      throw Error("Escolha uma cena para atualizar.");
    const item =
      prior && a.name === undefined
        ? capture(s, ws, prior.id, prior.name)
        : capture(
            s,
            ws,
            "view-" + crypto.randomUUID(),
            customName(rows, a.name),
          );
    if (prior && a.name === undefined) rows[rows.indexOf(prior)] = item;
    else rows.push(item);
    await store.set({ [key]: rows });
    applyScene(ws, item, tab.id, s.player?.id);
  });
}
