import { sessionStore } from "../core/session";
import { useEffect, useState } from "react";
import { panelKey } from "../core/side-panel";

type PanelState = { id: number; open: boolean };
// A real side panel belongs to one browser window. An ordinary panel.html
// tab (e.g. for testing) must never suppress another tab's navigation.
export function usePanelWindow(active: boolean) {
  const [state, update] = useState<PanelState>();
  useEffect(() => {
    if (!active || !chrome.sidePanel) return;
    let alive = true,
      seq = 0,
      id: number | undefined;
    function refresh() {
      const serial = ++seq;
      void (async () => {
        const current = await chrome.windows.getCurrent();
        if (!alive || serial !== seq || current.id === undefined) return;
        id = current.id;
        const key = panelKey(id);
        const { [key]: open } = await sessionStore().get(key);
        if (alive && serial === seq) update({ id, open: open === true });
      })().catch(() => {});
    }
    function event(windowId: number, open: boolean) {
      if (id === undefined) {
        refresh();
        return;
      }
      if (id === windowId) {
        ++seq;
        update({ id, open });
      }
    }
    const opened = ({ windowId }: chrome.sidePanel.PanelOpenedInfo) =>
      event(windowId, true);
    const closed = ({ windowId }: chrome.sidePanel.PanelClosedInfo) =>
      event(windowId, false);
    const visible = () => {
      if (!document.hidden) refresh();
    };
    const changed = (records: Record<string, chrome.storage.StorageChange>) => {
      if (id !== undefined && records[panelKey(id)])
        event(id, records[panelKey(id)].newValue === true);
    };
    sessionStore().onChanged.addListener(changed);
    chrome.sidePanel.onOpened.addListener(opened);
    chrome.sidePanel.onClosed.addListener(closed);
    chrome.tabs.onAttached.addListener(refresh);
    document.addEventListener("visibilitychange", visible);
    refresh();
    return () => {
      alive = false;
      sessionStore().onChanged.removeListener(changed);
      chrome.sidePanel.onOpened.removeListener(opened);
      chrome.sidePanel.onClosed.removeListener(closed);
      chrome.tabs.onAttached.removeListener(refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [active]);
  return state;
}
