import { menuBase, palettes } from "./atmosphere";
import { arrange, iconWidth, readingLayout, type Box } from "./pane-layout";
import { appButton, type RailState, type Action } from "./pane-api";
import { railIcons } from "./rail-plan";
import { musicLabel, activeMusic } from "./music-api";

// A new tab can pass through about:blank and either Chromium NTP URL
// before the extension or the destination site has its first document.
// Keep the window control across those transient pages. Never classify
// privileged settings, a different extension or a local file as a new tab.
export function menuTransition(url: string) {
  return (
    /^about:blank(?:[?#].*)?$/.test(url) ||
    /^chrome:\/\/(newtab|new-tab-page|new-tab-page-third-party)\/?(?:[?#].*)?$/.test(
      url,
    )
  );
}

export type Viewport = {
  width: number;
  height: number;
  scale: number;
  scrollbar: number;
  suspended: boolean;
  readingMinimum?: number;
};
export type MenuCommand = Action | { type: "closePlayer" };
type MenuKey = {
  label: string;
  icon: string;
  active: boolean;
  resting: boolean;
  group: number;
  movable?: boolean;
  child?: boolean;
};
export type MenuPlan = {
  buttons: MenuKey[];
  actions: MenuCommand[];
  box: Box;
  width: number;
  base: string;
  accent: string;
  dragIds?: Record<number, string>;
  space?: string;
};

// The geometry of the host tab is in CSS pixels. Convert to physical pixels
// just once and keep the toolbar the same size at different page zooms.
export function windowMenuPlan(
  s: RailState,
  v: Viewport,
  zoom: number,
): MenuPlan | undefined {
  const { width, height, scale, scrollbar } = v;
  if (
    ![width, height, scale, scrollbar, zoom].every(Number.isFinite) ||
    zoom < 0.25 ||
    zoom > 5 ||
    scale <= 0 ||
    scale > 25 ||
    scrollbar < 0 ||
    scrollbar > 100 ||
    width < 90 ||
    height < 100 ||
    width * scale > 32768 ||
    height * scale > 32768 ||
    s.apps.length > 96 ||
    v.suspended ||
    s.role !== "site" ||
    !s.showRail
  )
    return;
  // Snap to one physical pixel first. 46 DIP at 125% scaling must be
  // 58 px consistently, even when a tab is zoomed to 110%.
  const pixels = (dip: number) => Math.round((dip * scale) / zoom + 1e-6);
  const railWidth = iconWidth(s.slimRail, s.railPx);
  const css = pixels(railWidth) / scale;
  const units = (n: number) => Math.round(n * scale);
  const vw = units(width),
    vh = units(height);
  const surface = { ...s, menuWidth: css };
  const { railOffset } =
    typeof v.readingMinimum === "number" && Number.isFinite(v.readingMinimum)
      ? readingLayout(width, height, surface, v.readingMinimum)
      : arrange(width, surface);
  const top = s.hidden ? 0 : units(s.sceneTop ?? 0);
  const w = pixels(s.hidden ? 17 : railWidth),
    h = s.hidden ? Math.min(vh, pixels(62)) : vh - top;
  const right = s.side === "right";
  const x = right ? vw - units(railOffset + scrollbar) - w : units(railOffset);
  const y = s.hidden ? Math.round((vh - h) / 2) : top;
  if (w < 9 || w > 300 || h < 38 || vh < 100 || vw < 100 || x < 0 || x + w > vw)
    return;
  const box = { vw, vh, x, y, w, h, right, pair: s.pair, outside: 0 };
  const buttons: MenuKey[] = [];
  const actions: MenuCommand[] = [];
  const dragIds: Record<number, string> = {};
  const add = (
    group: number,
    icon: string,
    label: string,
    command: MenuCommand,
    active = false,
    resting = false,
  ) => {
    buttons.push({ group, icon, label: label.slice(0, 90), active, resting });
    actions.push(command);
  };
  if (s.hidden)
    add(0, right ? "hideLeft" : "hideRight", "Mostrar barra do Orla", {
      type: "toggle",
    });
  else {
    add(0, "wave", "Início do Orla", { type: "home" });
    add(0, "spaces", "Espaços de trabalho", { type: "spaces" });
    add(0, "panel", "Meu espaço", { type: "panel" }, s.drawer === "panel");
    add(
      1,
      "video",
      s.heldVideo
        ? "Voltar ao vídeo"
        : s.player
          ? "Fechar o Orla Player e pausar"
          : "Orla Player",
      s.heldVideo
        ? { type: "musicMode", mode: "hidden" }
        : { type: "closePlayer" },
      !!s.player,
    );
    add(
      1,
      s.music?.mode === "hidden" && s.music?.provider ? "beats" : "music",
      musicLabel,
      { type: "music" },
      activeMusic(s),
    );
    for (const app of railIcons(s)) {
      dragIds[buttons.length] = app.id;
      if (app.folder) {
        const open = s.expanded === app.id;
        add(
          1,
          open ? "folderOpen" : "folder",
          "Pasta " + app.name + " · " + app.folder.items.length,
          { type: "folder", id: app.id },
          open ||
            !!(
              s.drawer === "app" &&
              s.current &&
              app.folder.items.includes(s.current.id)
            ),
        );
        buttons[buttons.length - 1].movable = true;
        continue;
      }
      const { pressed, action } = appButton(s, app.id);
      const icon = [
        "whatsapp",
        "instagram",
        "discord",
        "x",
        "telegram",
        "muse",
      ].includes(app.id)
        ? "app-" + app.id
        : "letter";
      add(1, icon, app.name, action, pressed, s.resting.includes(app.id));
      const last = buttons[buttons.length - 1];
      last.movable = true;
      if (app.child) last.child = true;
    }
    add(
      1,
      "add",
      "Adicionar aplicativo",
      { type: "apps" },
      s.drawer === "apps",
    );
    add(
      2,
      "control",
      "Orla Control",
      { type: "control" },
      s.drawer === "control",
    );
    add(
      2,
      "divide",
      s.pair ? "Gerenciar divisão" : "Dividir páginas",
      { type: "divide" },
      s.pair || s.drawer === "divide",
    );
    add(
      2,
      right ? "left" : "right",
      right ? "Mover barra para a esquerda" : "Mover barra para a direita",
      { type: "move", side: right ? "left" : "right" },
    );
    add(
      2,
      "shield",
      "Bloqueador de anúncios",
      { type: "shield" },
      s.drawer === "shield",
    );
    add(2, "extensions", "Extensões e Chrome Web Store", {
      type: "extensions",
    });
    add(2, "history", "Histórico", { type: "history" }, s.drawer === "history");
    add(2, right ? "hideRight" : "hideLeft", "Ocultar barra do Orla", {
      type: "toggle",
    });
    add(
      2,
      "options",
      "Configurações da barra",
      { type: "options" },
      s.drawer === "options",
    );
  }
  const color = palettes[s.tone || "sakura"];
  return {
    buttons,
    actions,
    dragIds,
    space: s.spaceId,
    box,
    width: css,
    base: menuBase(s.tone || "sakura", !!s.autoTone, s.black),
    accent: color.accent,
  };
}
