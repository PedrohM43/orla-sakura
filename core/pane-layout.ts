import type { PlayerInfo } from "./player-api";
import { focusWidth, type FocusMode } from "./focus";
export type Edge = "left" | "right";
export const railWidth = 46;
export const slimRailWidth = 34;
export const clampRail = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n)
    ? Math.max(32, Math.min(72, Math.round(n)))
    : railWidth;
export const iconWidth = (slim?: boolean, width?: number) =>
  slim ? slimRailWidth : clampRail(width);
export const headerHeight = 56;
export type Box = {
  vw: number;
  vh: number;
  x: number;
  y: number;
  w: number;
  h: number;
  right: boolean;
  pair: boolean;
  outside: number;
};
// A narrow split can shrink the panel, but never silently switch to overlay.
export function placement(
  view: number,
  preferred: number,
  pinned: boolean,
  rail = railWidth,
) {
  const space = Math.max(0, view - rail);
  const pageMin = Math.min(
    250,
    Math.max(Math.min(space, 84), Math.floor(space * 0.36)),
  );
  const width = Math.max(
    0,
    Math.min(preferred, pinned ? space - pageMin : space),
  );
  return { width, inset: rail + (pinned ? width : 0), inline: pinned };
}
export function arrange(
  view: number,
  s: {
    side: Edge;
    openSide: Edge;
    width: number;
    pinned: boolean;
    showRail: boolean;
    slimRail?: boolean;
    railPx?: number;
    focus?: { mode: FocusMode };
    menuWidth?: number;
    showPanel: boolean;
    hidden: boolean;
    drawer: string | null;
    stage?: boolean;
    player?: Pick<PlayerInfo, "floating">;
  },
  rail = iconWidth(s.slimRail, s.railPx),
) {
  const icons = s.showRail && !s.hidden ? (s.menuWidth ?? rail) : 0;
  const open = s.showPanel && !s.hidden && !!s.drawer;
  const movie = s.showPanel && !s.hidden && !!s.player && !s.stage;
  // The player alone reserves its own space, even if the user normally
  // overlays apps. Opening an app reuses that column instead of adding one.
  const alone = movie && !s.player?.floating && !open;
  const preferred = alone
    ? Math.min(s.width, 460, Math.max(224, Math.round((view - icons) * 0.35)))
    : open
      ? s.width
      : 0;
  const mode = s.focus?.mode;
  const focused = !!mode && mode !== "together";
  const layout = placement(
    view,
    focusWidth(mode, Math.max(0, view - icons), preferred, open),
    alone || s.pinned || focused || !!s.stage,
    icons,
  );
  // A native webview occupies real window pixels. If there's no usable
  // corner beside it, temporarily keep the video above the app.
  const floating =
    movie &&
    !!s.player?.floating &&
    (!open || view - icons - layout.width >= 186);
  // side anchors the group in the viewport. openSide is the direction
  // from the icons to the app. Even in overlay, they share a single edge.
  const outer = (open || alone) && s.side === s.openSide;
  return {
    ...layout,
    floating,
    occupied: icons + layout.width,
    outer,
    offset: outer ? 0 : icons,
    railOffset: outer ? layout.width : 0,
    left: s.side === "left" ? layout.inset : 0,
    right: s.side === "right" ? layout.inset : 0,
  };
}
export function floatingMovie(
  view: number,
  height: number,
  side: Edge,
  occupied: number,
  movie: Pick<PlayerInfo, "corner" | "large">,
) {
  const free = Math.max(0, view - occupied);
  const gap = Math.min(14, Math.max(0, Math.floor((free - 180) / 2)));
  const preferred = movie.large
    ? Math.min(640, Math.max(365, Math.round(view * 0.45)))
    : Math.min(356, Math.max(245, Math.round(view * 0.28)));
  const width = Math.max(
    0,
    Math.min(free - gap * 2, preferred, Math.floor((height * 0.56 * 16) / 9)),
  );
  const left =
    (side === "left" ? occupied : 0) +
    (movie.corner.endsWith("l") ? gap : free - gap - width);
  const top = movie.corner.startsWith("t");
  return {
    width,
    left,
    top: top ? gap : "auto",
    bottom: top ? "auto" : gap,
  } as const;
}

// A single film can give a non-responsive site a little more room. When
// the page is too narrow even at that size, dock it on top. A floating
// movie, a split with an app and explicit focus choices keep their layout.
export function readingLayout(
  view: number,
  height: number,
  s: Parameters<typeof arrange>[1],
  minimum = 0,
) {
  const normal = arrange(view, s);
  if (
    !s.player ||
    s.player.floating ||
    s.drawer ||
    s.stage ||
    s.hidden ||
    !s.showPanel ||
    (s.focus?.mode && s.focus.mode !== "together")
  )
    return { ...normal, stacked: false };
  const icons = normal.occupied - normal.width;
  const available = Math.max(0, view - icons);
  const required = Math.max(520, Math.min(minimum, available));
  if (available - 240 < required && height >= 540) {
    return {
      ...normal,
      stacked: true,
      width: available,
      inset: icons,
      offset: icons,
      railOffset: 0,
      outer: false,
      left: s.side === "left" ? icons : 0,
      right: s.side === "right" ? icons : 0,
    };
  }
  const width = Math.min(normal.width, Math.max(208, available - required));
  return { ...arrange(view, { ...s, width }), stacked: false };
}
export function measure(
  slot: HTMLElement,
  side: Edge,
  pair = false,
  header = 0,
  standalone = false,
): Box | undefined {
  if (document.hidden || document.fullscreenElement || !slot.isConnected)
    return;
  return panelPixels(
    slot.getBoundingClientRect(),
    { width: innerWidth, height: innerHeight, scale: window.devicePixelRatio },
    side,
    pair,
    header,
    standalone,
  );
}
export function panelPixels(
  r: Pick<DOMRect, "left" | "top" | "right" | "bottom">,
  view: { width: number; height: number; scale: number },
  side: Edge,
  pair = false,
  header = 0,
  standalone = false,
): Box | undefined {
  const { width: innerWidth, height: innerHeight, scale } = view;
  if (
    ![
      innerWidth,
      innerHeight,
      scale,
      r.left,
      r.right,
      r.top,
      r.bottom,
      header,
    ].every(Number.isFinite) ||
    scale <= 0
  )
    return;
  const pixels = (v: number) => Math.round(v * scale);
  const handle = header > 0 ? 5 : 0;
  const x = pixels(Math.max(0, r.left + (side === "right" ? handle : 0))),
    y = pixels(Math.max(0, r.top + header));
  const w =
      pixels(Math.min(innerWidth, r.right - (side === "left" ? handle : 0))) -
      x,
    h = pixels(Math.min(innerHeight, r.bottom)) - y;
  if (w < 100 || h < 60 || y < 20) return;
  return {
    vw: pixels(innerWidth),
    vh: pixels(innerHeight),
    x,
    y,
    w,
    h,
    right: side === "right",
    pair,
    outside: standalone ? pixels(innerWidth) : 0,
  };
}
