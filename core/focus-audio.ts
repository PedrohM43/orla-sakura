import { belongsHere } from "./context";
import { sessionStore } from "./session";
import { paneKey } from "./pane-api";
import { panelKey } from "./side-panel";
import { playerKey } from "./player-api";
import type { FocusChoice } from "./focus";

type Player = { id: string; tab: number; floating: boolean };
const session = sessionStore();
const key = (owner: number) => "focus-muted:" + owner;

// Only undo a mute that Orla applied, never a user/site preference. A manual
// unmute wins even if a layout/resize notification arrives immediately after.
async function restore(id: number) {
  const tab = await chrome.tabs.get(id).catch(() => undefined);
  const info = tab?.mutedInfo;
  if (
    tab &&
    belongsHere(tab) &&
    info?.muted &&
    info.reason === "extension" &&
    info.extensionId === chrome.runtime.id
  ) {
    await chrome.tabs.update(id, { muted: false });
  }
}

export function syncFocusAudio(owner: number, closed = false) {
  return navigator.locks.request("orla-focus-sound-" + owner, async () => {
    const id = key(owner);
    const records = await session.get([
      id,
      paneKey(owner),
      playerKey(owner),
      panelKey(owner),
    ]);
    const prior = (records[id] as number[] | undefined) ?? [];
    const choice = records[paneKey(owner)] as
      (FocusChoice & { hidden?: boolean; drawer?: string }) | undefined;
    const player = records[playerKey(owner)] as Player | undefined;
    const enabled =
      !closed &&
      !records[panelKey(owner)] &&
      choice?.listening &&
      choice.listening !== "original" &&
      !choice.hidden &&
      (!choice.drawer || choice.drawer === "app") &&
      player &&
      !player.floating &&
      player.id === choice.soundPlayer;
    if (!enabled && !prior.length) return;
    const tabs = enabled
      ? await chrome.tabs.query({ windowId: owner }).catch(() => [])
      : [];
    const valid = (t: chrome.tabs.Tab) =>
      belongsHere(t) && !t.discarded && /^https?:\/\//.test(t.url || "");
    const page = tabs.find(
      (t) =>
        t.id === choice?.soundPage &&
        t.active &&
        valid(t) &&
        (t.splitViewId ?? -1) < 0,
    );
    const source = tabs.find(
      (t) => t.id === player?.tab && !t.active && valid(t),
    );
    const next: number[] = [];
    if (page?.id && source?.id) {
      if (choice?.listening === "player" || choice?.listening === "silent")
        next.push(page.id);
      if (choice?.listening === "page" || choice?.listening === "silent")
        next.push(source.id);
    }
    const held = new Set(prior);
    const commit = () =>
      held.size ? session.set({ [id]: [...held] }) : session.remove(id);
    // Apply the new mute first so briefly switching sources never plays both.
    try {
      for (const tabId of next) {
        if (held.has(tabId)) continue;
        const live = await chrome.tabs.get(tabId);
        if (
          live.windowId !== owner ||
          !valid(live) ||
          !live.mutedInfo ||
          live.mutedInfo.muted ||
          live.active !== (tabId === page?.id)
        )
          continue;
        held.add(tabId);
        await commit();
        try {
          await chrome.tabs.update(tabId, { muted: true });
        } catch {
          held.delete(tabId);
          await commit();
          throw Error("O navegador não conseguiu alternar o som das abas.");
        }
      }
    } finally {
      for (const tabId of prior) {
        if (next.includes(tabId)) continue;
        await restore(tabId);
        held.delete(tabId);
        await commit();
      }
    }
  });
}
