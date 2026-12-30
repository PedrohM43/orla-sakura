import { character, type Companion } from "./companion";

// The rail in the Sakura artwork slopes upwards to the right. Keep this in
// canvas coordinates so opening a side panel also shortens the walking path.
type Floor = { w: number; h: number; roof: number; cap: number };
function floorAt({ w, h, roof, cap }: Floor, x: number) {
  return Math.min(
    cap,
    roof ? h * 0.5 + (0.39 - (0.052 * x) / w) * roof : h * 0.88,
  );
}

// Coordinates are local to the remaining new-tab surface, after the panel
// and the rail take their share. The Sakura rail is part of the wallpaper.
export function friendLayout(
  p: Companion,
  w: number,
  h: number,
  after: number,
  footer: number,
  sakura: boolean,
) {
  const center = p.side === "left" ? 0.17 : p.side === "right" ? 0.83 : 0.515;
  const ground = {
    w,
    h,
    roof: sakura ? Math.max(h, (w * 941) / 1672) : 0,
    cap: Math.min(footer - 7, h - 4),
  };
  const floor = floorAt(ground, w * center);
  const space = floor - after - 10;
  const compact = space < 55 || w < 225;
  const mini = p.mode === "mini" || space < 108 || w < 405;
  const headroom = floorAt(ground, w * 0.87) - after - 10;
  const walk =
    !compact &&
    p.mode !== "mini" &&
    p.roam &&
    p.motion &&
    headroom >= 72 &&
    w >= 315;
  const want = mini
    ? 78
    : Math.min(294, w * 0.22, h * 0.268) * (p.mode === "scene" ? 1.2 : 1);
  const size = compact
    ? 36
    : Math.max(
        42,
        Math.floor(
          Math.min(
            walk ? headroom / 1.11 : space,
            w * 0.3,
            (want * p.size) / 100,
          ),
        ),
      );
  const x = Math.max(size / 2 + 16, Math.min(w - size / 2 - 16, w * center));
  const track = {
    ground,
    compact,
    size,
    walk,
    miniOnly: mini || size < 90,
    home: Math.round(x),
    side: p.side,
  };
  return perch(track, x);
}
type Track = {
  ground: Floor;
  compact: boolean;
  size: number;
  walk: boolean;
  miniOnly: boolean;
  home: number;
  side: Companion["side"];
};

export function perch(track: Track, position: number) {
  const { ground, size, compact, home, side } = track;
  const { w, h } = ground;
  const x = Math.round(position);
  const floor = floorAt(ground, x);
  const direction = x === home ? side : x < w / 2 ? "left" : "right";
  const room = (direction === "left" ? w - x : x) - size / 2 - 28;
  const bubbleWidth = Math.round(Math.min(267, Math.max(188, 0.188 * w), room));
  const badge = track.miniOnly || bubbleWidth < 156;
  const chatWidth = Math.max(1, Math.min(358, w - 20));
  const dx = badge
    ? x - chatWidth / 2
    : direction === "left"
      ? x + size / 2
      : x - size / 2 - chatWidth;
  const chatLeft = Math.round(Math.min(w - chatWidth - 10, Math.max(10, dx)));
  return {
    track,
    direction,
    compact,
    mini: badge,
    size,
    x,
    bottom: Math.round(h - floor),
    bubbleWidth,
    chatWidth,
    chatLeft,
    chatBottom: Math.max(8, Math.min(Math.round(h - floor), h - 280)),
  };
}

export type FriendLayout = ReturnType<typeof friendLayout>;

// Short excursions, with a rest at every waypoint and a regular return home.
// A click or focus can end a trip early, even partway along a sloped ledge.
export function nextWalk(
  from: FriendLayout,
  turn: number,
  avatar: Companion["avatar"],
) {
  const { track } = from;
  const { w } = track.ground;
  const margin = Math.max(track.size / 2 + 22, w * 0.15);
  const right = track.side !== "right";
  const path =
    track.side === "center"
      ? [0.8, 0.59, 0.33, 0.16, 0.36, null]
      : [0.41, 0.65, 0.83, 0.6, 0.39, null];
  let n = turn,
    x = from.x;
  while (Math.abs(x - from.x) < w * 0.09 && n < turn + path.length) {
    const location = path[n++ % path.length];
    x =
      location === null
        ? track.home
        : Math.round(
            Math.max(
              margin,
              Math.min(w - margin, w * (right ? location : 1 - location)),
            ),
          );
  }
  const to = perch(track, x);
  const gait = avatar === "custom" ? "fly" : character(avatar).gait;
  const stride = gait === "fly" ? 1.12 : gait === "hop" ? 0.48 : 0.4;
  const count = Math.max(
    2,
    Math.min(
      10,
      Math.round(Math.abs(x - from.x) / Math.max(45, track.size * stride)),
    ),
  );
  const period = gait === "fly" ? 1230 : gait === "hop" ? 625 : 560;
  return { to, turn: n, gait, period, duration: count * period };
}
