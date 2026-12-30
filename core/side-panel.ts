import { sessionStore } from "./session";
// A panel page can start loading before or after sidePanel.open resolves.
// The window-scoped signal contains only a timestamp, expires quickly and
// never carries page data, a question, a reply or a credential.
const requestKey = (id: number) => "showMuse:" + id;
export const panelKey = (id: number) => "panelOpen:" + id;
// Chromium reports windowId = -1 for SIDE_PANEL contexts in some builds.
// Use the real window ID from the native events, without any browsing data.
export function trackPanel() {
  chrome.sidePanel.onOpened.addListener(({ windowId }) => {
    void sessionStore().set({ [panelKey(windowId)]: true });
  });
  function forget(id: number) {
    void sessionStore().remove([panelKey(id), requestKey(id)]);
  }
  chrome.sidePanel.onClosed.addListener(({ windowId }) => forget(windowId));
  chrome.windows.onRemoved.addListener(forget);
}
export async function openMusePanel(id: number) {
  if (id < 0) throw Error("Janela indisponível.");
  await chrome.sidePanel.open({ windowId: id });
  await sessionStore().set({ [requestKey(id)]: Date.now() });
}

export function listenForMuse(id: number, show: () => void) {
  let alive = true;
  const key = requestKey(id);
  async function receive() {
    await navigator.locks.request(key, async () => {
      if (!alive) return;
      const record = await sessionStore().get(key);
      const timestamp = record[key];
      if (!alive || typeof timestamp !== "number") return;
      await sessionStore().remove(key);
      const age = Date.now() - timestamp;
      if (alive && age >= 0 && age < 20000) show();
    });
  }
  function changed(values: Record<string, chrome.storage.StorageChange>) {
    if (values[key]?.newValue !== undefined) void receive();
  }
  sessionStore().onChanged.addListener(changed);
  void receive();
  return () => {
    alive = false;
    sessionStore().onChanged.removeListener(changed);
  };
}
