import { belongsHere } from "./context";
import { trustedUI } from "./frame";
import { nativeMusic } from "./native-pane";
import { musicBridge } from "./music-bridge.js";
import {
  safeCover,
  serviceById,
  matchesService,
  type MusicCommand,
  type MusicData,
  type MusicState,
  type MusicId,
  type MusicTrack,
} from "./music-api";

const commands: MusicCommand[] = [
  "status",
  "toggle",
  "pause",
  "next",
  "previous",
  "repeat",
  "shuffle",
  "like",
  "volume",
  "seek",
  "queue",
];
const text = (s: unknown) =>
  (typeof s === "string" ? s : "")
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ")
    .trim()
    .slice(0, 140);
const track = (data: MusicTrack) => ({
  title: text(data?.title),
  artist: text(data?.artist),
  duration: text(data?.duration).slice(0, 10),
});
const number = (v: unknown, max = 604800) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(max, Math.max(0, v))
    : 0;
const options = (xs: unknown) =>
  commands.filter((c) => Array.isArray(xs) && xs.includes(c));
function normalize(provider: MusicId, data: MusicData): MusicData {
  return {
    ...track(data),
    album: text(data.album),
    cover: safeCover(provider, data.cover),
    available: data.available === true,
    paused: data.paused !== false,
    length: number(data.length),
    time: number(data.time),
    volume: number(data.volume, 1),
    supported: options(data.supported),
    active: options(data.active),
    queue: Array.isArray(data.queue)
      ? data.queue
          .slice(0, 6)
          .map((row) => ({
            ...track(row),
            cover: safeCover(provider, row?.cover),
          }))
          .filter((x) => x.title)
      : [],
  };
}

export async function mediaCommand(
  owner: number,
  state: MusicState,
  command: MusicCommand,
  value = 0,
) {
  const site = serviceById(state.provider);
  if (
    !site ||
    !commands.includes(command) ||
    !Number.isFinite(value) ||
    (command === "queue" &&
      (!Number.isInteger(value) || value < 0 || value > 5))
  )
    return;
  let result: MusicData | null | undefined;
  if (state.tab === undefined) {
    result = await nativeMusic(owner, site.id, command, value);
  } else {
    const tab = await chrome.tabs.get(state.tab).catch(() => undefined);
    if (
      !tab?.id ||
      tab.windowId !== owner ||
      !belongsHere(tab) ||
      tab.discarded ||
      tab.pendingUrl ||
      !matchesService(site, tab.url)
    )
      return;
    const [reply] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      world: "ISOLATED",
      func: musicBridge,
      args: [site.id, command, value],
    });
    result = reply?.result;
  }
  return result ? normalize(site.id, result) : undefined;
}

export function watchMusic(
  load: (owner: number) => Promise<{ music?: MusicState }>,
) {
  chrome.runtime.onMessage.addListener((msg, s, reply) => {
    if (
      msg?.cmd !== "orla-music-control" ||
      !s.tab?.id ||
      s.id !== chrome.runtime.id ||
      !belongsHere(s.tab)
    )
      return;
    const owner = s.tab.windowId,
      tab = s.tab.id;
    void (async () => {
      if (!(await trustedUI(s)) || !Number.isSafeInteger(owner)) return;
      const state = (await load(owner)).music;
      if (!state?.provider || (state.mode === "hidden" && !state.quick)) return;
      const current = await chrome.tabs.get(tab);
      if (current.windowId !== owner || !belongsHere(current)) return;
      if (!current.active) {
        // In split view the rail may live in the other, still visible half.
        if ((current.splitViewId ?? -1) < 0) return;
        const [active] = await chrome.tabs.query({
          active: true,
          windowId: owner,
        });
        if (
          !active ||
          !belongsHere(active) ||
          current.splitViewId !== active.splitViewId
        )
          return;
      }
      return mediaCommand(owner, state, msg.command, msg.value);
    })().then(
      (data) => reply(data ?? null),
      () => reply(null),
    );
    return true;
  });
}
