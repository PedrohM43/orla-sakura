import type { Edge, Box } from "./pane-layout";
import type { PlayerInfo } from "./player-api";
import type { MusicState, MusicAction } from "./music-api";
import type { Tone } from "./atmosphere";
import type { Viewport } from "./window-menu";
import type { Assistant } from "./companion";
import type { FocusState, FocusMode, FocusSource } from "./focus";
import type { RailEdit, RailPlan } from "./rail-plan";
import type { SceneAction, SceneView } from "./scene-presets";

export type RailItem = { id: string; name: string; host: string };
export type Drawer =
  | "music"
  | "notebook"
  | "control"
  | "muse"
  | "apps"
  | "panel"
  | "history"
  | "divide"
  | "options"
  | "app"
  | "shield";
export type PageStatus = {
  host?: string;
  loading?: boolean;
  error?: string;
  canBack?: boolean;
  canForward?: boolean;
  subview?: boolean;
  shared?: boolean;
  zoom?: number;
};
export type RailState = {
  role: "site" | "player" | "off";
  hidden: boolean;
  apps: RailItem[];
  side: Edge;
  openSide: Edge;
  showRail: boolean;
  slimRail?: boolean;
  railPx?: number;
  railPlan?: RailPlan;
  spaceId?: string;
  spaceName?: string;
  scenes?: SceneView;
  sceneActive?: boolean;
  sceneTop?: number;
  stage?: boolean;
  expanded?: string;
  focus?: FocusState;
  focusActive?: boolean;
  menuWidth?: number;
  tone?: Tone;
  autoTone?: boolean;
  black?: boolean;
  showPanel: boolean;
  drawer: Drawer | null;
  current?: RailItem;
  resting: string[];
  pair: boolean;
  pinned: boolean;
  width: number;
  status?: PageStatus;
  player?: PlayerInfo;
  heldVideo?: boolean;
  music?: MusicState;
  musicReturn?: boolean;
};
export type BrowserControl =
  "reload" | "back" | "forward" | "home" | "smaller" | "larger";
export type Action =
  | MusicAction
  | SceneAction
  | {
      type:
        | "state"
        | "toggle"
        | "hide"
        | "home"
        | "extensions"
        | "spaces"
        | "fix"
        | "fallback"
        | "museTools"
        | Exclude<Drawer, "app">;
    }
  | { type: "app"; id: string; reveal?: boolean }
  | { type: "companion"; id: Exclude<Assistant, "ollama"> }
  | { type: "pin"; url: string; split: false }
  | { type: "move" | "movePanel"; side: Edge }
  | { type: "width"; width: number }
  | { type: "railSize"; width: number }
  | { type: "folder"; id: string }
  | { type: "organize"; edit: RailEdit; space: string }
  | { type: "focus"; mode: FocusMode }
  | { type: "focusSound"; value: boolean }
  | { type: "focusAudio"; value: FocusSource }
  | { type: "navigate"; op: BrowserControl }
  | { type: "place"; id: string; box?: Box };

// The site rail and the new tab must agree even when the optional local
// tools are open. Only the actual web app is toggled by a second click.
export function appButton(s: RailState, id: string) {
  const active = s.drawer === "app" && s.current?.id === id;
  const muse = id === "muse";
  const action: Action = active
    ? { type: "hide" }
    : muse
      ? { type: "muse" }
      : { type: "app", id };
  return { action, pressed: active || (muse && s.drawer === "muse") };
}

export const paneKey = (owner: number) => "drawer:" + owner;
export class PaneUnavailable extends Error {
  constructor() {
    super("A barra do Orla ainda está iniciando. Tente outra vez.");
  }
}

export async function requestPane(
  action: Action,
  owner?: number,
  readingMinimum?: number,
): Promise<RailState> {
  // Retry reads only while Chromium wakes the versioned service worker.
  const delays = action.type === "state" ? [0, 120, 400, 1000, 2200] : [0];
  for (const ms of delays) {
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
    let result;
    try {
      if (!chrome.runtime?.id) break;
      const viewport: Viewport | undefined =
        window === top && !document.hidden && action.type === "state"
          ? {
              width: innerWidth,
              height: innerHeight,
              scale: devicePixelRatio,
              readingMinimum,
              // In quirks mode the root's width includes our reserved margin.
              // Only the viewport scrollbar belongs in the native coordinates.
              scrollbar: scrollbarWidth(),
              suspended:
                !!document.fullscreenElement ||
                (location.protocol === "chrome-extension:" &&
                  !!document.querySelector("dialog[open]")),
            }
          : undefined;
      result = await chrome.runtime.sendMessage({
        cmd: "orla-pane",
        viewport,
        action,
        owner,
      });
    } catch {
      continue;
    }
    if (result?.error) throw Error(result.error);
    if (result?.state) return result.state;
    if (result?.unsupported) throw Error("Esta janela não tem barra lateral.");
  }
  throw new PaneUnavailable();
}
export async function controlPane(action: Action): Promise<RailState> {
  const win = await chrome.windows.getCurrent();
  if (win.id === undefined) throw Error("Janela indisponível.");
  return requestPane(action, win.id);
}
function scrollbarWidth() {
  const element =
    document.compatMode === "BackCompat"
      ? document.body
      : document.documentElement;
  const offset = element?.clientWidth ? innerWidth - element.clientWidth : 0;
  return offset > 0 && offset <= 96 ? offset : 0;
}
