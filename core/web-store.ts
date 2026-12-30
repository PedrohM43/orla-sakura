// Parse only public detail links. Never forward search parameters (including
// account and referral information) or use a URL supplied by a website as a
// download target. Chromium receives the original, signed CRX3 response.
export const storeHome = "https://chromewebstore.google.com/";
export const validExtensionId = (id: string) => /^[a-p]{32}$/.test(id);
export function storeId(raw?: string): string | undefined {
  if (!raw || raw.length > 4096 || /[\u0000-\u001f\\]/.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.username || url.password) return;
    const prefix =
      url.origin === "https://chromewebstore.google.com"
        ? "/detail/"
        : url.origin === "https://chrome.google.com"
          ? "/webstore/detail/"
          : "";
    if (!prefix || !url.pathname.startsWith(prefix)) return;
    const fields = url.pathname
      .slice(prefix.length)
      .replace(/\/$/, "")
      .split("/");
    if (fields.length > 2 || fields.some((p) => !p || /%2f|%5c/i.test(p)))
      return;
    const id = fields.at(-1)!;
    if (validExtensionId(id)) return id;
  } catch {}
}
export function storePage(id: string) {
  if (!validExtensionId(id)) throw Error("Identificador de extensão inválido.");
  return storeHome + "detail/" + id;
}
export function packageRequest(id: string, browserVersion: string) {
  if (!validExtensionId(id) || !/^\d{2,4}\.\d+\.\d+\.\d+$/.test(browserVersion))
    throw Error("Não foi possível identificar a versão do navegador.");
  const request = new URL("https://clients2.google.com/service/update2/crx");
  request.searchParams.set("response", "redirect");
  request.searchParams.set("acceptformat", "crx3");
  request.searchParams.set("prodversion", browserVersion);
  request.searchParams.set("x", "id=" + id + "&installsource=ondemand&uc");
  return request.href;
}

export type StoreEntry = { id: string; tab: number; name: string };
export function listing(tab: chrome.tabs.Tab): StoreEntry | undefined {
  const id = storeId(tab.url);
  if (!id || !tab.id || tab.incognito || tab.pendingUrl) return;
  const name = (tab.title || "")
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, "")
    .replace(/\s*[-–—]\s*(Chrome Web Store|Loja do Chrome)\s*$/i, "")
    .trim()
    .slice(0, 100);
  return { id, name: name || id, tab: tab.id };
}

// Called only by an explicit command from Orla's own menu. The selected
// detail page must still be in this window when the command is processed.
export async function requestInstall(entry: StoreEntry, owner: number) {
  const id = entry.id;
  if (!validExtensionId(id) || id === chrome.runtime.id)
    throw Error("Escolha outra extensão.");
  const installed = (await chrome.management.getAll()).some((x) => x.id === id);
  const target = await chrome.tabs.get(entry.tab);
  if (target.windowId !== owner || listing(target)?.id !== id)
    throw Error("A página da extensão mudou. Abra os detalhes novamente.");
  if (installed) {
    await chrome.tabs.create({
      windowId: owner,
      url: "chrome://extensions/?id=" + id,
    });
    return "installed";
  }
  const version =
    navigator.userAgent.match(/Chrome\/(\d+\.\d+\.\d+\.\d+)/)?.[1] || "";
  const url = packageRequest(id, version);
  // Navigate the store tab, just like an ordinary user-initiated download.
  // No sideloading, automatic approval or extension unpacking.
  await chrome.tabs.update(entry.tab, { active: true, url });
  return "requested";
}

const menuId = "orla-install-from-store";
export function trackStore() {
  if (!chrome.contextMenus) return;
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.create(
      {
        id: menuId,
        title: "Adicionar esta extensão ao Orla…",
        contexts: ["page"],
        documentUrlPatterns: [
          storeHome + "detail/*",
          "https://chrome.google.com/webstore/detail/*",
        ],
      },
      () => {
        void chrome.runtime.lastError;
      },
    );
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== menuId || !tab || (info.frameId ?? 0) !== 0) return;
    const entry = listing(tab);
    if (!entry || storeId(info.pageUrl) !== entry.id) return;
    void requestInstall(entry, tab.windowId).catch(() => {
      void chrome.tabs.create({
        windowId: tab.windowId,
        url: chrome.runtime.getURL("index.html#extensions"),
      });
    });
  });
}
