import { belongsHere } from "./context";
import { savedAddresses, type Space } from "./spaces";

type Tab = Pick<
  chrome.tabs.Tab,
  "id" | "url" | "pendingUrl" | "incognito" | "windowId"
>;

// Never snapshot a user's whole browsing session. Only the picker saves
// individual, reviewed HTTPS links, with no parameters, titles or fragments.
export function windowAddresses(tabs: Tab[], owner: number) {
  const found = new Map<string, number>();
  for (const tab of tabs) {
    if (tab.windowId !== owner || !belongsHere(tab) || !tab.id) continue;
    const [url] = savedAddresses([tab.pendingUrl || tab.url]);
    if (url && !found.has(url)) found.set(url, tab.id);
  }
  return found;
}

export async function restoreSpaceTabs(
  owner: number,
  space: Space,
  only?: string,
) {
  return navigator.locks.request("orla-space-restore-" + owner, async () => {
    const w = await chrome.windows.get(owner);
    if (!belongsHere(w) || w.type !== "normal")
      throw Error("Janela indisponível.");
    const live = windowAddresses(
      await chrome.tabs.query({ windowId: owner }),
      owner,
    );
    const urls = savedAddresses(space.tabs).filter(
      (url) => !only || url === only,
    );
    const created: number[] = [];
    let reused = 0;
    for (const url of urls) {
      const id = live.get(url);
      if (id) {
        if (only) await chrome.tabs.update(id, { active: true });
        reused++;
        continue;
      }
      const page = await chrome.tabs.create({
        url,
        windowId: owner,
        active: !!only,
      });
      if (page.id) created.push(page.id);
    }
    // Never move or rename existing tabs, split views or user-managed groups.
    if (created.length > 1) {
      try {
        const groupId = await chrome.tabs.group({
          tabIds: created as [number, ...number[]],
          createProperties: { windowId: owner },
        });
        const colors = {
          personal: "purple",
          conversation: "green",
          cinema: "red",
          work: "blue",
          study: "cyan",
          gaming: "pink",
          custom: "orange",
        } as const;
        await chrome.tabGroups.update(groupId, {
          title: space.name,
          color: colors[space.style],
        });
      } catch {
        return { created: created.length, reused, ungrouped: true };
      }
    }
    return { created: created.length, reused, ungrouped: false };
  });
}
