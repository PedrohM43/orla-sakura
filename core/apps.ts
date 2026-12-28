// Browser tabs retain the service's own origin, cookies and login flow. No
// requests are issued on startup or merely to render icons in the dock.
export type AppLink = { id: string; name: string; url: string };
export const socialApps: AppLink[] = [
  { id: "whatsapp", name: "WhatsApp", url: "https://web.whatsapp.com/" },
  { id: "instagram", name: "Instagram", url: "https://www.instagram.com/" },
  { id: "discord", name: "Discord", url: "https://discord.com/app" },
  { id: "x", name: "X", url: "https://x.com/" },
  { id: "telegram", name: "Telegram", url: "https://web.telegram.org/" },
  { id: "muse", name: "Muse", url: "https://muse.ai/" },
];
const trusted = new Map(socialApps.map(({ id, url }) => [id, url]));
const controls = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;

function validated({ id, name, url }: AppLink): AppLink {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/i.test(id))
    throw Error("Identificador de aplicativo inválido.");
  if (typeof name !== "string" || !name.trim() || controls.test(name))
    throw Error("Informe o nome do aplicativo.");
  const raw = typeof url === "string" ? url.trim() : "";
  const invalid = "Use um endereço HTTPS válido sem usuário nem senha.";
  if (
    !raw ||
    /[\s\\]/u.test(raw) ||
    controls.test(raw) ||
    /^[/?#]/.test(raw) ||
    (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https:\/\//i.test(raw))
  )
    throw Error(invalid);
  let address: URL;
  try {
    const complete = /^https:\/\//i.test(raw) ? raw : "https://" + raw;
    if (
      /^https:\/\/[/?#]/i.test(complete) ||
      /^https:\/\/[^/?#]*@/i.test(complete)
    )
      throw Error(invalid);
    address = new URL(complete);
  } catch {
    throw Error(invalid);
  }
  if (
    address.protocol !== "https:" ||
    address.username ||
    address.password ||
    address.hostname.startsWith(".") ||
    address.hostname.includes("..") ||
    (!address.hostname.includes(".") &&
      address.hostname !== "localhost" &&
      !address.hostname.startsWith("[")) ||
    (trusted.has(id) && trusted.get(id) !== address.href)
  )
    throw Error(invalid);
  return { id, name: name.trim(), url: address.href };
}

export function makeApp(name: string, url: string): AppLink {
  return validated({ id: "custom-" + crypto.randomUUID(), name, url });
}

// Show only a site's HTTPS origin in the picker, never a tab title, private
// URL, conversation path, access token or fragment. Store nothing on discovery.
export function appOrigins(
  tabs: { url?: string; incognito?: boolean; active?: boolean }[],
  apps: AppLink[],
) {
  const seen = new Set(apps.map((app) => new URL(app.url).origin));
  const result: { host: string; url: string }[] = [];
  for (const tab of tabs) {
    if (!tab.url || tab.incognito) continue;
    try {
      const site = new URL(tab.url);
      if (
        site.protocol !== "https:" ||
        site.username ||
        site.password ||
        seen.has(site.origin)
      )
        continue;
      const root = validated({ id: "site", name: site.host, url: site.origin });
      seen.add(site.origin);
      const entry = { host: site.host, url: root.url };
      if (tab.active) result.unshift(entry);
      else result.push(entry);
    } catch {
      // Ignore internal, incomplete or unsupported addresses.
    }
  }
  return result;
}

function cleanList(input: AppLink[], strict: boolean) {
  const result: AppLink[] = [];
  const ids = new Set<string>(),
    urls = new Set<string>();
  for (const item of input) {
    try {
      const app = validated(item);
      if (ids.has(app.id) || urls.has(app.url))
        throw Error("Este aplicativo já está na barra.");
      ids.add(app.id);
      urls.add(app.url);
      result.push(app);
    } catch (e) {
      // Ignore a damaged entry when reading, without rewriting stored data.
      if (strict) throw e;
    }
  }
  return result;
}

export async function getApps(): Promise<AppLink[]> {
  const { apps } = await chrome.storage.local.get("apps");
  return cleanList(Array.isArray(apps) ? apps : socialApps, false);
}

// Every instance of the manager (new tabs, other windows and the side panel)
// sees a snapshot. Apply changes to the newest list under one profile lock.
export type AppEdit = (current: AppLink[]) => AppLink[];
export async function saveApps(edit: AppEdit | AppLink[]): Promise<void> {
  await navigator.locks.request("orla-app-list", async () => {
    const next = typeof edit === "function" ? edit(await getApps()) : edit;
    const clean = cleanList(next, true);
    await chrome.storage.local.set({ apps: clean });
  });
}
export const moveApp =
  (id: string, by: -1 | 1): AppEdit =>
  (current) => {
    const index = current.findIndex((item) => item.id === id);
    const target = index + by;
    if (index < 0 || target < 0 || target >= current.length) return current;
    const next = current.slice();
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  };

export type AppPane = {
  appId: string;
  appTabId: number;
  mainTabId: number;
  splitViewId: number;
};
type Tab = chrome.tabs.Tab;
const paneKey = (windowId: number) => "appPane:" + windowId;
const split = (tab: Tab) => (tab.splitViewId ?? -1) >= 0;

async function currentWindow() {
  const { id } = await chrome.windows.getCurrent();
  if (id === undefined || id < 0) throw Error("Abra uma janela do navegador.");
  return id;
}

// The dock can be open in the new tab and in a side panel at the same time.
// Serialize mutations per window and recheck Chromium's current split IDs.
async function inWindow<T>(run: (id: number) => Promise<T>): Promise<T> {
  const id = await currentWindow();
  return navigator.locks.request("orla-apps:" + id, () => run(id));
}

async function ownedPane(
  windowId: number,
  tabs: Tab[],
): Promise<AppPane | null> {
  const key = paneKey(windowId);
  const pane = (await chrome.storage.session.get(key))[key] as
    AppPane | undefined;
  return matchingPane(windowId, tabs, pane);
}
function matchingPane(windowId: number, tabs: Tab[], pane?: AppPane) {
  if (
    !pane ||
    typeof pane.appId !== "string" ||
    !Number.isInteger(pane.splitViewId) ||
    pane.splitViewId < 0 ||
    pane.appTabId === pane.mainTabId
  )
    return null;
  const pair = tabs.filter(
    (t) => t.windowId === windowId && t.splitViewId === pane.splitViewId,
  );
  return pair.length === 2 &&
    pair.some((t) => t.id === pane.mainTabId) &&
    pair.some((t) => t.id === pane.appTabId)
    ? pane
    : null;
}

export async function getAppPane(): Promise<AppPane | null> {
  const windowId = await currentWindow();
  const key = paneKey(windowId);
  const state = await chrome.storage.session.get(key);
  if (!state[key]) return null;
  const tabs = await chrome.tabs.query({ windowId });
  const pane = matchingPane(windowId, tabs, state[key] as AppPane);
  return pane &&
    tabs.some((t) => t.active && t.splitViewId === pane.splitViewId)
    ? pane
    : null;
}

async function release(windowId: number, pane: AppPane) {
  await chrome.tabs.unsplit(pane.splitViewId);
  await chrome.storage.session.remove(paneKey(windowId));
}

export async function closeAppPane(): Promise<boolean> {
  return inWindow(async (windowId) => {
    const tabs = await chrome.tabs.query({ windowId });
    const pane = await ownedPane(windowId, tabs);
    if (
      !pane ||
      !tabs.some((t) => t.active && t.splitViewId === pane.splitViewId)
    )
      return false;
    await release(windowId, pane);
    // Leave the app open so an unsent message or login is never discarded.
    await chrome.tabs.update(pane.mainTabId, { active: true });
    return true;
  });
}

function match(app: AppLink, tab: Tab) {
  const raw = tab.pendingUrl || tab.url;
  if (!raw) return false;
  if (raw === app.url) return true;
  try {
    // A service at the origin root often navigates to a thread or inbox.
    // Keep explicitly saved subpaths, queries and fragments distinct.
    const current = new URL(raw);
    const saved = new URL(app.url);
    return (
      current.protocol === "https:" &&
      current.origin === saved.origin &&
      (trusted.has(app.id) ||
        (saved.pathname === "/" && !saved.search && !saved.hash))
    );
  } catch {
    return false;
  }
}

// Keep only browser-assigned IDs for recent launches, in volatile storage.
// A site that has navigated to another origin is never matched by its ID.
type PendingApp = { appId: string; tabId: number; at: number };
const startKey = (windowId: number) => "appStarts:" + windowId;

async function recentStarts(windowId: number) {
  const key = startKey(windowId);
  const value = (await chrome.storage.session.get(key))[key] as
    PendingApp[] | undefined;
  const now = Date.now();
  return Array.isArray(value)
    ? value.filter(
        (s) => Number.isInteger(s?.tabId) && now >= s.at && now - s.at < 30000,
      )
    : [];
}

async function createAppTab(
  app: AppLink,
  windowId: number,
  active: boolean,
  index?: number,
) {
  const tab = await chrome.tabs.create({
    windowId,
    url: app.url,
    active,
    ...(index === undefined ? {} : { index }),
  });
  if (tab.id !== undefined) {
    try {
      const previous = await recentStarts(windowId);
      const start: PendingApp = {
        appId: app.id,
        tabId: tab.id,
        at: Date.now(),
      };
      await chrome.storage.session.set({
        [startKey(windowId)]: [
          start,
          ...previous.filter((s) => s.appId !== app.id),
        ].slice(0, 16),
      });
    } catch {
      // The tab already exists. A storage error must never cause another open.
    }
  }
  return tab;
}

async function showTab(
  windowId: number,
  app: AppLink,
  tab?: Tab,
): Promise<Tab> {
  if (tab?.id !== undefined) {
    const focused = await chrome.tabs.update(tab.id, { active: true });
    if (focused) return focused;
    return chrome.tabs.get(tab.id);
  }
  return createAppTab(app, windowId, true);
}

// Coalesce repeated actions from a single UI while the cross-view window lock
// is being acquired. The map belongs to this extension document, never to a site.
const openings = new Map<string, Promise<Tab>>();

export async function openApp(
  input: AppLink,
  mode: "side" | "tab" = "side",
): Promise<Tab> {
  const app = validated(input);
  const key = JSON.stringify([app.id, app.url, mode]);
  const existing = openings.get(key);
  if (existing) return existing;
  const action = inWindow(async (windowId) => {
    let tabs = await chrome.tabs.query({ windowId });
    const active = tabs.find((t) => t.active);
    const pane = await ownedPane(windowId, tabs);
    const here = pane && active?.splitViewId === pane.splitViewId;
    const main = here ? tabs.find((t) => t.id === pane.mainTabId) : active;
    // Chromium may temporarily omit both URLs between creating a tab and
    // committing its first navigation, even if another split has replaced it.
    const waiting = tabs.some((t) => !t.url && !t.pendingUrl)
      ? (await recentStarts(windowId)).find((s) => s.appId === app.id)
      : undefined;
    const matches = (tab: Tab) =>
      match(app, tab) ||
      (!!waiting && !tab.url && !tab.pendingUrl && tab.id === waiting.tabId);
    const same =
      pane &&
      pane.appId === app.id &&
      tabs.find((t) => t.id === pane.appTabId && matches(t));
    let target =
      same ||
      tabs.find((t) => t.active && matches(t)) ||
      tabs.find((t) => !split(t) && matches(t)) ||
      tabs.find((t) => matches(t));
    if (mode === "tab") {
      if (same && pane) await release(windowId, pane);
      return showTab(windowId, app, target);
    }
    if (here && same) return same;
    if (
      !main ||
      main.id === undefined ||
      main.id === target?.id ||
      (split(main) && !here) ||
      (target && split(target) && !same) ||
      !chrome.tabs.createSplit ||
      !chrome.tabs.unsplit
    )
      return showTab(windowId, app, target);

    // A new unpinned, ungrouped app cannot pair with a pinned or grouped
    // tab. Do not unpin or ungroup a user's tabs to make them compatible.
    if (
      main.pinned !== (target?.pinned ?? false) ||
      main.groupId !== (target?.groupId ?? -1)
    )
      return showTab(windowId, app, target);
    const mainId = main.id;
    let createdId: number | undefined;
    try {
      if (pane) {
        await release(windowId, pane);
        if (here && !main.active)
          await chrome.tabs.update(mainId, { active: true });
      }
      // createSplit requires adjacent tabs with matching group and pin state.
      tabs = await chrome.tabs.query({ windowId });
      const anchor = tabs.find((t) => t.id === mainId);
      if (!anchor || !anchor.active || split(anchor))
        return showTab(windowId, app, target);
      if (target?.id !== undefined) {
        const existing = tabs.find((t) => t.id === target?.id);
        if (!existing || !matches(existing))
          throw Error("O aplicativo mudou de aba.");
        if (
          split(existing) ||
          existing.pinned !== anchor.pinned ||
          existing.groupId !== anchor.groupId
        )
          return showTab(windowId, app, existing);
        const position = anchor.index - (existing.index < anchor.index ? 1 : 0);
        if (existing.index !== position)
          await chrome.tabs.move(target.id, { index: position });
      } else {
        target = await createAppTab(app, windowId, false, anchor.index);
        createdId = target.id;
      }
      if (target.id === undefined) return target;
      const appTabId = target.id;
      const splitViewId = await chrome.tabs.createSplit([appTabId, mainId]);
      try {
        const state: AppPane = {
          appId: app.id,
          appTabId,
          mainTabId: mainId,
          splitViewId,
        };
        await chrome.storage.session.set({ [paneKey(windowId)]: state });
      } catch (e) {
        // Do not leave a split the close button cannot identify.
        await chrome.tabs.unsplit(splitViewId);
        throw e;
      }
      return await chrome.tabs.get(appTabId);
    } catch {
      // A move or split can be denied by platform policy or a tab closing.
      // Reuse the tab that was just opened instead of navigating a second time.
      const live = await chrome.tabs.query({ windowId });
      return showTab(
        windowId,
        app,
        live.find((t) => t.id !== undefined && t.id === createdId) ||
          live.find((t) => t.id === target?.id && matches(t)) ||
          live.find((t) => matches(t)),
      );
    }
  });
  openings.set(key, action);
  try {
    return await action;
  } finally {
    openings.delete(key);
  }
}
