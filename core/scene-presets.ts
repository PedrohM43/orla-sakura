import type { Edge } from "./pane-layout";
import type { MusicState } from "./music-api";
import { clampPanelWidth } from "./settings";
import type { Drawer } from "./pane-api";
import type { FocusChoice } from "./focus";

export const sceneKey = (space: string) => "orla.views.v1:" + space;
export const sceneHeight = 50;
export const sceneLimit = 11;
export type SceneItem = {
  id: string;
  name: string;
  side: Edge;
  openSide: Edge;
  app?: string;
  notebook: boolean;
  pinned: boolean;
  width: number;
  muted: boolean;
  stage: boolean;
};
export type SceneBaseline = FocusChoice & {
  side?: Edge;
  openSide?: Edge;
  drawer?: Drawer | null;
  app?: string;
  hidden?: boolean;
};
export type SceneRun = {
  space: string;
  before: SceneBaseline;
  active?: string;
  pinned?: boolean;
  width?: number;
  muted?: boolean;
  stage?: boolean;
  tab?: number;
  player?: string;
};
export type SceneView = {
  active?: string;
  appNotice?: string;
  list: Pick<SceneItem, "id" | "name">[];
  space: string;
  changed: boolean;
  muted: boolean;
  movie: boolean;
  stage: boolean;
  canSave: boolean;
  canListen: boolean;
  canPlay: boolean;
};
export type SceneAction =
  | { type: "scenes" }
  | { type: "selectScene"; id: string; space: string }
  | { type: "saveScene"; space: string; name?: string }
  | { type: "deleteScene"; space: string; id: string }
  | { type: "sceneSound" | "sceneSwap" | "sceneStage" }
  | { type: "sceneVideo" };

const safeText = (name: unknown) => {
  if (
    typeof name !== "string" ||
    /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    return "";
  const text = name.trim().replace(/\s+/g, " ");
  return text.length <= 26 ? text : "";
};
const defaultNames = ["Conversar", "Trabalho", "Cinema"];
export const builtIn = ["chat", "work", "cinema"];
export function initialScenes(
  p: { railSide: Edge; openSide: Edge; panelWidth: number },
  ids: string[],
): SceneItem[] {
  const app = ids.includes("whatsapp")
    ? "whatsapp"
    : ids.find((id) => ["discord", "telegram", "instagram"].includes(id));
  return builtIn.map((id, i) => ({
    id,
    name: defaultNames[i],
    side: p.railSide,
    openSide: p.openSide,
    ...(i === 0 && app ? { app } : {}),
    notebook: i === 1,
    pinned: true,
    width: i === 1 ? 540 : p.panelWidth,
    muted: i === 1,
    stage: true,
  }));
}
export function sceneList(raw: unknown, initial: SceneItem[]): SceneItem[] {
  const items = initial.map((s) => ({ ...s })),
    seen = new Set<string>();
  if (!Array.isArray(raw)) return items;
  for (const row of raw.slice(0, sceneLimit)) {
    const id = row?.id;
    if (typeof id !== "string" || seen.has(id)) continue;
    const index = builtIn.indexOf(id);
    if (index < 0 && !/^view-[a-z0-9-]{1,50}$/.test(id)) continue;
    const name = index >= 0 ? defaultNames[index] : safeText(row.name);
    if (
      !name ||
      !["left", "right"].includes(row.side) ||
      !["left", "right"].includes(row.openSide)
    )
      continue;
    if (
      index < 0 &&
      (items.length >= sceneLimit ||
        items.some((x) => x.name.toLowerCase() === name.toLowerCase()))
    )
      continue;
    const app =
      typeof row.app === "string" && /^[a-z0-9_-]{1,80}$/i.test(row.app)
        ? row.app
        : undefined;
    const item: SceneItem = {
      id,
      name,
      side: row.side,
      openSide: row.openSide,
      ...(app ? { app } : {}),
      notebook: !app && row.notebook === true,
      width: clampPanelWidth(row.width),
      pinned: row.pinned !== false,
      muted: row.muted === true,
      stage: row.stage !== false,
    };
    if (index >= 0) items[index] = item;
    else items.push(item);
    seen.add(id);
  }
  return items;
}
export function customName(list: Pick<SceneItem, "name">[], raw: unknown) {
  const name = safeText(raw);
  if (!name) throw Error("Dê à cena um nome de 1 a 26 caracteres.");
  if (list.some((s) => s.name.toLowerCase() === name.toLowerCase()))
    throw Error("Já existe uma cena com esse nome.");
  if (list.length >= sceneLimit)
    throw Error("Este espaço já tem oito cenas personalizadas.");
  return name;
}
export function sameLayout(a: SceneItem, b: SceneItem) {
  return (
    a.side === b.side &&
    a.openSide === b.openSide &&
    a.app === b.app &&
    a.notebook === b.notebook &&
    a.width === b.width &&
    a.pinned === b.pinned &&
    a.muted === b.muted &&
    a.stage === b.stage
  );
}

// Temporary runtime state is strictly per window. The persistent copy
// never includes the media ticket, tab id, URL, notes or conversation.
export type SceneWindow = SceneBaseline & {
  music?: MusicState;
  sceneRun?: SceneRun;
  expanded?: string;
};
const keys = [
  "side",
  "openSide",
  "drawer",
  "app",
  "hidden",
  "focus",
  "soundPage",
  "soundPlayer",
  "savedSound",
  "followSound",
  "listening",
] as const;
export function beginScenes(ws: SceneWindow, space: string) {
  if (ws.sceneRun) return;
  const before: SceneBaseline = {};
  for (const key of keys)
    if (ws[key] !== undefined) Object.assign(before, { [key]: ws[key] });
  ws.sceneRun = { space, before };
  ws.hidden = false;
}
export function leaveScenes(ws: SceneWindow) {
  if (!ws.sceneRun) return;
  const { before } = ws.sceneRun;
  for (const key of keys) delete ws[key];
  delete ws.sceneRun;
  Object.assign(ws, before);
}
export function applyScene(
  ws: SceneWindow,
  s: SceneItem,
  tab?: number,
  player?: string,
) {
  const run = ws.sceneRun;
  if (!run) return;
  for (const key of keys) delete ws[key];
  ws.side = s.side;
  ws.openSide = s.openSide;
  ws.hidden = false;
  ws.drawer = s.app ? "app" : s.notebook ? "notebook" : null;
  if (s.app) ws.app = s.app;
  Object.assign(run, {
    active: s.id,
    muted: s.muted,
    pinned: s.pinned,
    width: s.width,
    stage: s.stage,
    tab,
    player,
  });
}
