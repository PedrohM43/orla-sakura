import { belongsHere } from "./context";

export type MediaSeat = {
  compactGroup?: number;
  protectedFromDiscard: boolean;
};

const label = "▶";

// Keep the live document in its window. A minimized window still creates
// a Windows taskbar entry and can steal focus while Chromium attaches it.
// Collapse only our own single-tab group. Preserve user groups and pins.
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
  const id = tab.id;
  const seat: MediaSeat = { protectedFromDiscard: false };
  if (tab.autoDiscardable) {
    const updated = await chrome.tabs
      .update(id, { autoDiscardable: false })
      .catch(() => undefined);
    seat.protectedFromDiscard = updated?.autoDiscardable === false;
  }
  try {
    const current = await chrome.tabs.get(id);
    if (!belongsHere(current) || current.windowId !== tab.windowId) {
      await restoreSource(id, seat);
      return;
    }
    if (
      current.active ||
      current.pinned ||
      current.groupId >= 0 ||
      current.pendingUrl ||
      (current.splitViewId ?? -1) >= 0
    )
      return seat;
    const group = await chrome.tabs.group({
      tabIds: [id],
      createProperties: { windowId: tab.windowId },
    });
    try {
      const after = await chrome.tabs.get(id);
      if (after.groupId !== group || after.windowId !== tab.windowId)
        return seat;
      if (!after.active) {
        await chrome.tabGroups.update(group, {
          title: label,
          color: "purple",
          collapsed: true,
        });
        seat.compactGroup = group;
        return seat;
      }
    } catch {
      // Grouping is optional. Losing it must never interrupt playback.
    }
    await releaseGroup(id, group, true);
  } catch {
    // Some browser configurations do not allow grouping.
  }
  return seat;
}

export function sourceInWindow(tabs: chrome.tabs.Tab[], id: number) {
  return tabs.find((t) => t.id === id && belongsHere(t) && !t.discarded);
}

async function releaseGroup(id: number, group: number, unfinished = false) {
  const [state, members] = await Promise.all([
    chrome.tabGroups.get(group).catch(() => undefined),
    chrome.tabs.query({ groupId: group }).catch(() => []),
  ]);
  if (
    state &&
    (state.title === label || (unfinished && !state.title)) &&
    members.length === 1 &&
    members[0].id === id &&
    belongsHere(members[0])
  )
    await chrome.tabs.ungroup(id).catch(() => {});
}

export async function restoreSource(id: number, seat: MediaSeat) {
  const tab = await chrome.tabs.get(id).catch(() => undefined);
  if (!tab || !belongsHere(tab)) return;
  if (seat.protectedFromDiscard && !tab.autoDiscardable)
    await chrome.tabs.update(id, { autoDiscardable: true }).catch(() => {});
  if (seat.compactGroup !== undefined && tab.groupId === seat.compactGroup)
    await releaseGroup(id, seat.compactGroup);
}
