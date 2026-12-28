// A panel page can start loading before or after sidePanel.open resolves.
// The window-scoped signal contains only a timestamp, expires quickly and
// never carries page data, a question, a reply or a credential.
const requestKey = (id: number) => "showMuse:" + id;
export const panelKey = (id: number) => "panelOpen:" + id;
// Chromium reports windowId = -1 for SIDE_PANEL contexts in some builds.
// Use the real window ID from the native events, without any browsing data.
export function trackPanel() {
  chrome.sidePanel.onOpened.addListener(({ windowId }) => {
    void chrome.storage.session.set({ [panelKey(windowId)]: true });
  });
  function forget(id: number) {
    void chrome.storage.session.remove([panelKey(id), requestKey(id)]);
  }
  chrome.sidePanel.onClosed.addListener(({ windowId }) => forget(windowId));
  chrome.windows.onRemoved.addListener(forget);
}
export async function openMusePanel(id: number) {
  if (id < 0) throw Error("Janela indisponível.");
  await chrome.sidePanel.open({ windowId: id });
  await chrome.storage.session.set({ [requestKey(id)]: Date.now() });
}

export function listenForMuse(id: number, show: () => void) {
  let alive = true;
  const key = requestKey(id);
  async function receive() {
    await navigator.locks.request(key, async () => {
      if (!alive) return;
      const record = await chrome.storage.session.get(key);
      const timestamp = record[key];
      if (!alive || typeof timestamp !== "number") return;
      await chrome.storage.session.remove(key);
      const age = Date.now() - timestamp;
      if (alive && age >= 0 && age < 20000) show();
    });
  }
  function changed(values: Record<string, chrome.storage.StorageChange>) {
    if (values[key]?.newValue !== undefined) void receive();
  }
  chrome.storage.session.onChanged.addListener(changed);
  void receive();
  return () => {
    alive = false;
    chrome.storage.session.onChanged.removeListener(changed);
  };
}
