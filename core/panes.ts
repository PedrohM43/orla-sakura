import { getApps, socialApps, type AppLink } from "./apps";
import {
  paneKey,
  type Action,
  type RailItem,
  type RailState,
  type Drawer,
} from "./pane-api";
import type { Edge } from "./pane-layout";
import { playerInfo, stopPlayer, trackPlayer } from "./player-host";
import { change, settings, validLink, type Settings } from "./settings";
import { panelKey } from "./side-panel";
import { surface, topSite, trackFrames, trustedUI } from "./frame";
import {
  clearPanelSessions,
  hideView,
  navigateView,
  onPanelEvent,
  placeView,
  pruneViews,
  retryView,
  stopViews,
  viewInfo,
} from "./native-pane";

// This record is per normal browser window. It never owns another window
// or a tab, and it contains neither service URLs nor browsing history.
type Workspace = {
  side?: Edge;
  openSide?: Edge;
  drawer?: Drawer | null;
  app?: string;
  hidden?: boolean;
};
type Sender = chrome.runtime.MessageSender;
type Tab = chrome.tabs.Tab;
const session = chrome.storage.session;
const base = chrome.runtime.getURL("");
const ignore = () => {};
const load = async (owner: number): Promise<Workspace> =>
  (await session.get(paneKey(owner)))[paneKey(owner)] || {};
const save = (owner: number, value: Workspace) =>
  session.set({ [paneKey(owner)]: value });
const locked = <T>(id: number, fn: () => Promise<T>) =>
  navigator.locks.request("orla-views", { mode: "shared" }, () =>
    navigator.locks.request("orla-drawer-" + id, fn),
  );
const revKey = (id: number) => "view-rev:" + id;
const browser = (url?: string) => /^https?:\/\//.test(url || "");
const homepage = (url?: string) =>
  url?.startsWith(base + "index.html") || url?.startsWith("chrome://newtab");
const item = (a: AppLink): RailItem => ({
  id: a.id,
  name: a.name,
  host: new URL(a.url).host,
});
const visible = (t: Tab, active?: Tab) =>
  t.active ||
  ((active?.splitViewId ?? -1) >= 0 && t.splitViewId === active!.splitViewId);

async function pin(url: string, p: Settings): Promise<AppLink> {
  const entry = p.pins.find((x) => x.url === url);
  if (!entry) throw Error("O link não está mais fixado.");
  const href = validLink(entry.url);
  if (!href.startsWith("https://"))
    throw Error("O painel só aceita páginas HTTPS.");
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(href),
  );
  return {
    id:
      "pin-" +
      Array.from(new Uint8Array(bytes), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
    name: entry.title || "Página fixada",
    url: href,
  };
}
async function findApp(id: string | undefined, apps: AppLink[], p: Settings) {
  if (!id) return;
  if (!id.startsWith("pin-"))
    return (
      apps.find((app) => app.id === id) ||
      (id === "muse" ? socialApps.find((a) => a.id === "muse") : undefined)
    );
  for (const entry of p.pins) {
    const candidate = await pin(entry.url, p).catch(() => undefined);
    if (candidate?.id === id) return candidate;
  }
}
function setDrawer(ws: Workspace, kind: Drawer | null, app?: string) {
  ws.drawer = kind;
  if (app) ws.app = app;
  else delete ws.app;
  if (kind) ws.hidden = false;
}

// WebView2 is available only on Windows. Never start a web session just
// because a new tab was painted, and never create a tab as a fallback.
async function showMuse(owner: number, ws: Workspace, toggle = false) {
  if ((await chrome.runtime.getPlatformInfo()).os === "win") {
    retryView(owner);
    setDrawer(ws, "app", "muse");
  } else {
    setDrawer(ws, toggle && ws.drawer === "muse" && !ws.hidden ? null : "muse");
  }
}

const signals = new Set<number>();
function refresh(owner: number) {
  if (signals.has(owner)) return;
  signals.add(owner);
  // Group a burst of history, navigation and zoom events into a single read.
  setTimeout(() => {
    signals.delete(owner);
    void notify(owner).catch(ignore);
  }, 20);
}
async function notify(owner: number) {
  const tabs = await chrome.tabs.query({ windowId: owner });
  const active = tabs.find((t) => t.active);
  await Promise.allSettled([
    session.set({ [revKey(owner)]: crypto.randomUUID() }),
    ...tabs
      .filter(
        (t) =>
          t.id &&
          !t.incognito &&
          !t.discarded &&
          visible(t, active) &&
          browser(t.url),
      )
      .map((t) =>
        chrome.tabs.sendMessage(t.id!, { cmd: "refresh-rail" }, { frameId: 0 }),
      ),
  ]);
}

async function info(
  owner: number,
  sender: Sender,
  ws: Workspace,
  p: Settings,
  apps: AppLink[],
  tabs: Tab[],
) {
  const hosted = await session.get([panelKey(owner), "nativeRail:" + owner]);
  const standalone = sender.url?.split("#")[0] === base + "rail.html";
  const native =
    sender.url?.split("#")[0] === base + "panel.html" || standalone;
  const isSite = topSite(sender) || surface(sender);
  const side = ws.side || p.railSide;
  const openSide = ws.openSide || p.openSide;
  let showRail = true;
  const tab = tabs.find((t) => t.id === sender.tab?.id);
  const active = tabs.find((t) => t.active);
  const split = active?.splitViewId ?? -1;
  const pair = split >= 0;
  let allowed = native || (!hosted[panelKey(owner)] && p.dock);
  if (!native && tab && !visible(tab, active)) allowed = false;
  if (!native && pair && tab) {
    const pages = tabs
      .filter(
        (t) => t.splitViewId === split && (browser(t.url) || homepage(t.url)),
      )
      .sort((a, b) => a.index - b.index);
    // The rail and its app belong to the same eligible page in a split.
    // Swapping their order must never move the app to the other page.
    const host = side === "left" ? pages[0] : pages.at(-1);
    showRail = host?.id === tab.id;
    if (!showRail) allowed = false;
  }
  const hidden =
    (!native || standalone) &&
    (ws.hidden ?? ((isSite || standalone) && p.siteRailHidden));
  // A visible native rail owns just the icons. The page still hosts its
  // drawer and the video, both at offset zero inside the narrower viewport.
  const externalIcons =
    isSite &&
    !!hosted["nativeRail:" + owner] &&
    side === "left" &&
    openSide === "right" &&
    !hidden;
  const app = ws.drawer === "app" ? await findApp(ws.app, apps, p) : undefined;
  // The Chromium side panel takes over the icons and apps. Keep the movie
  // on the visible page, without a duplicate rail or a second viewer.
  const player =
    showRail &&
    !hidden &&
    !native &&
    !surface(sender) &&
    tab &&
    visible(tab, active) &&
    (allowed || hosted[panelKey(owner)])
      ? await playerInfo(owner, p, tabs, tab)
      : undefined;
  const result: RailState = {
    role: allowed ? "site" : player ? "player" : "off",
    hidden,
    side,
    openSide,
    showRail: showRail && !externalIcons && (allowed || !player),
    showPanel: showRail,
    apps: apps.map(item),
    drawer:
      hidden || !allowed || (ws.drawer === "app" && !app)
        ? null
        : (ws.drawer ?? null),
    current: app ? item(app) : undefined,
    pair,
    pinned: p.panelPinned,
    width: p.panelWidth,
    player,
    ...viewInfo(owner, app?.id),
  };
  return { result, app, tab, native };
}

async function run(owner: number, sender: Sender, a: Action) {
  const [ws, p, apps, tabs] = await Promise.all([
    load(owner),
    settings(),
    getApps(),
    chrome.tabs.query({ windowId: owner }),
  ]);
  const { result, app, tab, native } = await info(
    owner,
    sender,
    ws,
    p,
    apps,
    tabs,
  );
  if (a.type === "state") return result;
  if (
    a.type === "place" &&
    !a.box &&
    !surface(sender) &&
    tab?.id &&
    app?.id === a.id
  ) {
    hideView(owner, tab.id);
    return result;
  }
  // Only the site containing the visible edge, or our own UI, can act.
  if (
    result.role === "player" ||
    (result.role === "off" && (topSite(sender) || surface(sender)))
  )
    return result;
  if (a.type === "place") {
    if (
      surface(sender) ||
      !app ||
      a.id !== app.id ||
      result.drawer !== "app" ||
      !result.showPanel ||
      (!native && !tab) ||
      result.role === "off"
    )
      return result;
    const target = native ? -1 : tab!.id!;
    if (!a.box) hideView(owner, target);
    else await placeView(owner, target, app, a.box);
    return result;
  }
  if (a.type === "navigate") {
    if (!app || !["back", "reload", "home", "larger", "smaller"].includes(a.op))
      return result;
    if (
      a.op === "reload" &&
      result.status?.error &&
      result.status.error !== "navigation"
    ) {
      retryView(owner);
      refresh(owner);
    } else navigateView(owner, app.id, a.op);
    return result;
  }
  const before = JSON.stringify(ws);
  switch (a.type) {
    case "move":
    case "movePanel":
      if (a.side !== "left" && a.side !== "right") return result;
      if (a.type === "movePanel") {
        if (a.side === p.openSide) delete ws.openSide;
        else ws.openSide = a.side;
      } else {
        if (a.side === p.railSide) delete ws.side;
        else ws.side = a.side;
      }
      if (native && sender.url === base + "panel.html") {
        if (!ws.drawer) setDrawer(ws, "panel");
        await chrome.sidePanel.close({ windowId: owner }).catch(ignore);
      }
      break;
    case "app": {
      const next =
        apps.find((x) => x.id === a.id) ||
        (a.id === "muse" && a.reveal && !topSite(sender)
          ? socialApps.find((x) => x.id === "muse")
          : undefined);
      if (!next) throw Error("Este app não está mais na barra.");
      retryView(owner);
      if (!a.reveal && app?.id === next.id && !result.hidden)
        setDrawer(ws, null);
      else setDrawer(ws, "app", next.id);
      break;
    }
    case "pin": {
      if (topSite(sender)) return result;
      const pinned = await pin(a.url, p);
      retryView(owner);
      setDrawer(ws, "app", pinned.id);
      break;
    }
    case "toggle":
      if (native && sender.url === base + "panel.html") {
        await chrome.sidePanel.close({ windowId: owner }).catch(ignore);
      }
      ws.hidden = !result.hidden;
      break;
    case "hide":
      setDrawer(ws, null);
      break;
    case "fix":
      p.panelPinned = !p.panelPinned;
      await change({ panelPinned: p.panelPinned });
      break;
    case "width":
      if (!Number.isFinite(a.width)) return result;
      p.panelWidth = Math.max(300, Math.min(740, Math.round(a.width)));
      await change({ panelWidth: p.panelWidth });
      break;
    case "home":
      if (!tab && !native) return result;
      // Return to an existing home if possible. Never spawn a new tab.
      setDrawer(ws, null);
      const home = tabs.find((t) => homepage(t.url));
      if (home?.id) await chrome.tabs.update(home.id, { active: true });
      else {
        const id = tab?.id ?? tabs.find((t) => t.active)?.id;
        if (id) await chrome.tabs.update(id, { url: base + "index.html" });
      }
      break;
    case "muse":
      if (topSite(sender) && !apps.some((x) => x.id === "muse")) return result;
      await showMuse(owner, ws, true);
      break;
    case "museTools":
      setDrawer(ws, "muse");
      break;
    case "panel":
    case "divide":
    case "apps":
    case "options":
    case "history":
      setDrawer(ws, ws.drawer === a.type && !result.hidden ? null : a.type);
      break;
    default:
      return result;
  }
  if (JSON.stringify(ws) !== before) {
    if (ws.drawer !== "app" || ws.app !== app?.id || ws.hidden) hideView(owner);
    await save(owner, ws);
  }
  refresh(owner);
  return (await info(owner, sender, ws, p, apps, tabs)).result;
}

let endingSessions = false;
async function clearSessions(sender: Sender, wanted?: number) {
  if (!(await trustedUI(sender)))
    throw Error("Abra o painel do Orla para continuar.");
  const owner = sender.tab?.windowId ?? wanted;
  if (
    owner === undefined ||
    !Number.isInteger(owner) ||
    owner < 0 ||
    (await chrome.runtime.getPlatformInfo()).os !== "win"
  )
    throw Error("Painel indisponível.");
  if (endingSessions) throw Error("Já há uma limpeza em andamento.");
  endingSessions = true;
  try {
    // An in-flight layout update should not make a confirmed action fail.
    await navigator.locks.request(
      "orla-views",
      { signal: AbortSignal.timeout(5000) },
      async () => {
        const win = await chrome.windows.get(owner);
        if (
          !win.focused ||
          win.incognito ||
          win.type !== "normal" ||
          (sender.tab &&
            !(await chrome.tabs.query({ windowId: owner, active: true })).some(
              (t) => t.id === sender.tab?.id,
            ))
        )
          throw Error("Volte à janela ativa para encerrar as sessões.");
        await clearPanelSessions(owner, async () => {
          const wins = await chrome.windows.getAll({ windowTypes: ["normal"] });
          for (const w of wins) {
            if (w.id === undefined || w.incognito) continue;
            const ws = await load(w.id);
            if (ws.drawer !== "app") continue;
            setDrawer(ws, null);
            hideView(w.id);
            await save(w.id, ws);
            refresh(w.id);
          }
        });
      },
    );
  } catch (error) {
    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    )
      throw Error("Barra ocupada. Tente novamente em instantes.");
    throw error;
  } finally {
    endingSessions = false;
  }
}

async function handle(a: Action, sender: Sender, wanted?: number) {
  const site = topSite(sender);
  if (!site && !(await trustedUI(sender))) return;
  const owner = sender.tab?.windowId ?? wanted;
  if (
    owner === undefined ||
    !Number.isInteger(owner) ||
    owner < 0 ||
    sender.tab?.incognito
  )
    return;
  if (site && a.type === "fallback") {
    await chrome.sidePanel.open({ windowId: owner });
    a = { type: "state" };
  }
  const win = await chrome.windows.get(owner);
  if (win.incognito || win.type !== "normal") return;
  return locked(owner, () => run(owner, sender, a));
}

export async function openTool(owner: number, kind: "muse" | "panel") {
  await locked(owner, async () => {
    const ws = await load(owner);
    const old = ws.app;
    if (kind === "muse") await showMuse(owner, ws);
    else setDrawer(ws, kind);
    if (!ws.app || old !== ws.app) hideView(owner);
    await save(owner, ws);
    refresh(owner);
  });
}
async function changes(changes: Record<string, chrome.storage.StorageChange>) {
  const { oldValue, newValue } = changes.prefs || {};
  const prev = oldValue as Partial<Settings> | undefined;
  const next = newValue as Partial<Settings> | undefined;
  const side = (prev?.railSide ?? "left") !== (next?.railSide ?? "left");
  const openSide = (prev?.openSide ?? "right") !== (next?.openSide ?? "right");
  const hidden = prev?.siteRailHidden !== next?.siteRailHidden;
  const video = JSON.stringify(prev?.player) !== JSON.stringify(next?.player);
  const links =
    !!changes.apps || JSON.stringify(prev?.pins) !== JSON.stringify(next?.pins);
  if (
    !side &&
    !openSide &&
    !hidden &&
    !video &&
    !links &&
    !(["dock", "panelWidth", "panelPinned"] as const).some(
      (key) => prev?.[key] !== next?.[key],
    )
  )
    return;
  const wins = await chrome.windows.getAll({ windowTypes: ["normal"] });
  const [p, apps] = await Promise.all([settings(), getApps()]);
  const ids = new Set(apps.map((x) => x.id));
  ids.add("muse");
  if (links)
    for (const entry of p.pins) {
      const link = await pin(entry.url, p).catch(() => undefined);
      if (link) ids.add(link.id);
    }
  await Promise.allSettled(
    wins.map(async (win) => {
      const owner = win.id;
      if (!owner || win.incognito) return;
      await locked(owner, async () => {
        const ws = await load(owner);
        const before = JSON.stringify(ws);
        if (side) delete ws.side;
        if (openSide) delete ws.openSide;
        if (hidden) delete ws.hidden;
        if (links) {
          pruneViews(owner, ids);
          if (ws.app && !ids.has(ws.app)) setDrawer(ws, null);
          if (ws.drawer === "muse" && !apps.some((a) => a.id === "muse"))
            setDrawer(ws, null);
        }
        if (!p.dock) {
          setDrawer(ws, null);
          stopViews(owner);
          await stopPlayer(owner);
        }
        if (hidden && p.siteRailHidden) hideView(owner);
        if (before !== JSON.stringify(ws)) await save(owner, ws);
        refresh(owner);
      });
    }),
  );
}

// Updating the unpacked extension does not replay a manifest script in
// existing tabs. Attach the rail without reloading the user's documents.
async function reconnectSites() {
  const open = await chrome.tabs.query({
    url: ["http://*/*", "https://*/*"],
    discarded: false,
  });
  await Promise.allSettled(
    open.map(async (tab) => {
      if (!tab.id || tab.incognito || tab.pendingUrl) return;
      const video = await chrome.tabs
        .sendMessage(tab.id, { cmd: "orla-video-injected" }, { frameId: 0 })
        .catch(() => undefined);
      if (!video?.ready)
        await chrome.scripting
          .executeScript({
            target: { tabId: tab.id, allFrames: true },
            files: ["player-source.js"],
            world: "ISOLATED",
          })
          .catch(ignore);
      const ack = await chrome.tabs
        .sendMessage(tab.id, { cmd: "refresh-rail" }, { frameId: 0 })
        .catch(() => undefined);
      if (!ack?.rail)
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, frameIds: [0] },
          files: ["site-rail.js"],
          world: "ISOLATED",
        });
    }),
  );
}
export function trackPanes() {
  trackFrames();
  trackPlayer(refresh, async (owner, split) => {
    if (!(await settings()).dock)
      throw Error("Ative a barra lateral nas preferências do Orla.");
    await locked(owner, async () => {
      const ws = await load(owner);
      ws.hidden = false;
      if (split) {
        setDrawer(ws, "divide");
        hideView(owner);
      } else if (ws.drawer === undefined) ws.drawer = null;
      await save(owner, ws);
      refresh(owner);
    });
  });
  onPanelEvent(refresh, (owner) => {
    void locked(owner, async () => {
      const ws = await load(owner);
      setDrawer(ws, null);
      hideView(owner);
      await save(owner, ws);
      refresh(owner);
    }).catch(ignore);
  });
  chrome.runtime.onInstalled.addListener(() => {
    void reconnectSites().catch(ignore);
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (
      msg?.cmd === "orla-clear-panel-sessions" &&
      sender.id === chrome.runtime.id
    ) {
      clearSessions(sender, msg.owner)
        .then(() => reply({ ok: true }))
        .catch((e: unknown) =>
          reply({
            error:
              e instanceof Error
                ? e.message
                : "Não foi possível encerrar as sessões.",
          }),
        );
      return true;
    }
    if (
      msg?.cmd !== "orla-pane" ||
      sender.id !== chrome.runtime.id ||
      !msg.action
    )
      return;
    handle(msg.action, sender, msg.owner)
      .then((state) => reply(state ? { state } : { unsupported: true }))
      .catch((error: unknown) =>
        reply({
          error:
            error instanceof Error
              ? error.message
              : "O painel não está disponível.",
        }),
      );
    return true;
  });
  chrome.windows.onRemoved.addListener((owner) => {
    stopViews(owner);
    void session.remove([paneKey(owner), revKey(owner), "nativeRail:" + owner]);
  });
  chrome.storage.onChanged.addListener((records, area) => {
    if (area === "local" && (records.prefs || records.apps))
      void changes(records).catch(ignore);
    if (area === "session")
      for (const key of Object.keys(records)) {
        if (key.startsWith("panelOpen:") || key.startsWith("nativeRail:")) {
          const owner = Number(key.split(":")[1]);
          hideView(owner);
          refresh(owner);
        }
      }
  });
  chrome.tabs.onActivated.addListener(({ windowId }) => {
    hideView(windowId);
    refresh(windowId);
  });
  chrome.tabs.onUpdated.addListener((id, detail, tab) => {
    if (detail.status === "loading" || "splitViewId" in detail)
      hideView(tab.windowId, id);
    if (detail.status || "splitViewId" in detail) refresh(tab.windowId);
  });
  chrome.tabs.onMoved.addListener((_, info) => refresh(info.windowId));
  chrome.tabs.onRemoved.addListener((id, info) => {
    hideView(info.windowId, id);
    if (!info.isWindowClosing) refresh(info.windowId);
  });
  chrome.tabs.onDetached.addListener((id, info) => {
    hideView(info.oldWindowId, id);
    refresh(info.oldWindowId);
  });
  chrome.tabs.onAttached.addListener((_, info) => refresh(info.newWindowId));
  chrome.windows.onFocusChanged.addListener((id) => {
    if (id >= 0) refresh(id);
  });
  chrome.commands.onCommand.addListener((cmd, activeTab) => {
    if (cmd === "toggle-rail" && activeTab && !activeTab.incognito) {
      const owner = activeTab.windowId;
      void locked(owner, async () => {
        const ws = await load(owner);
        ws.hidden = !(
          ws.hidden ??
          (browser(activeTab.url) && (await settings()).siteRailHidden)
        );
        if (ws.hidden) hideView(owner);
        await save(owner, ws);
        refresh(owner);
      }).catch(ignore);
    }
  });
}
