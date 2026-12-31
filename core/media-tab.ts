import { belongsHere } from "./context";

export type MediaSeat = {
  window: number;
  index: number;
  pinned: boolean;
  group: number;
  discardable: boolean;
};

// Chromium has no tabs.hide(). Transfer the original WebContents with
// tabId, without navigating it, and keep its id, document and media session.
// Never minimize the user's window or adopt a tab from another profile.
export async function dockSource(
  tab: chrome.tabs.Tab,
): Promise<MediaSeat | undefined> {
  if (
    !tab.id ||
    !belongsHere(tab) ||
    tab.active ||
    tab.pendingUrl ||
    tab.discarded ||
    (tab.splitViewId ?? -1) >= 0
  )
    return;
  const aux = await chrome.windows.create({
    tabId: tab.id,
    type: "normal",
    state: "minimized",
    focused: false,
    incognito: tab.incognito,
  });
  if (!aux?.id || aux.id === tab.windowId) return;
  const seat: MediaSeat = {
    window: aux.id,
    index: tab.index,
    pinned: tab.pinned,
    group: tab.groupId,
    discardable: tab.autoDiscardable,
  };
  try {
    const after = await chrome.tabs.get(tab.id);
    if (!belongsHere(after) || after.windowId !== aux.id || !belongsHere(aux))
      return;
    if (aux.state !== "minimized")
      await chrome.windows.update(aux.id, {
        state: "minimized",
        focused: false,
      });
    if (tab.autoDiscardable)
      await chrome.tabs
        .update(tab.id, { autoDiscardable: false })
        .catch(() => {});
    return seat;
  } catch {
    await restoreSource(tab.windowId, tab.id, seat);
  }
}

export async function sourceInWindow(
  tabs: chrome.tabs.Tab[],
  id: number,
  seat?: MediaSeat,
) {
  const tab =
    tabs.find((t) => t.id === id) ??
    (seat ? await chrome.tabs.get(id).catch(() => undefined) : undefined);
  return tab &&
    belongsHere(tab) &&
    !tab.discarded &&
    (!seat || seat.window === tab.windowId)
    ? tab
    : undefined;
}

// Only the specific tab may be returned. Opening other documents or moving
// the source manually never lets the player move/close an unrelated tab.
export async function restoreSource(
  owner: number,
  id: number,
  seat: MediaSeat,
  closing = false,
) {
  const tab = await chrome.tabs.get(id).catch(() => undefined);
  if (!tab || !belongsHere(tab)) return;
  if (seat.discardable && !tab.autoDiscardable)
    await chrome.tabs.update(id, { autoDiscardable: true }).catch(() => {});
  if (tab.windowId !== seat.window) return;
  const target = await chrome.windows.get(owner).catch(() => undefined);
  const aux = await chrome.windows
    .get(seat.window, { populate: true })
    .catch(() => undefined);
  if (!aux || !belongsHere(aux)) return;
  if (target && belongsHere(target) && target.type === "normal") {
    const contents = await chrome.tabs
      .query({ windowId: owner })
      .catch(() => []);
    const index = Math.min(seat.index, contents.length);
    const moved = await chrome.tabs
      .move(id, { windowId: owner, index })
      .catch(() => undefined);
    if (moved) {
      if (seat.pinned && !tab.pinned)
        await chrome.tabs.update(id, { pinned: true }).catch(() => {});
      if (seat.group >= 0 && contents.some((t) => t.groupId === seat.group))
        await chrome.tabs
          .group({ tabIds: [id], groupId: seat.group })
          .catch(() => {});
      return;
    }
  }
  // Closing the browser must also end its private media session. This is
  // only the still-minimized original with no user-created tabs alongside.
  if (
    closing &&
    !target &&
    aux.state === "minimized" &&
    aux.tabs?.length === 1 &&
    aux.tabs[0].id === id &&
    !tab.pendingUrl
  ) {
    await chrome.tabs.remove(id).catch(() => {});
  } else if (aux.state === "minimized") {
    await chrome.windows
      .update(seat.window, { state: "normal", focused: false })
      .catch(() => {});
  }
}
