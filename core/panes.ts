import { sessionStore, profileOrPrivate } from "./session";
import {
  editRail,
  normalizeRail,
  railPlanKey,
  privateWidthKey,
} from "./rail-plan";
import { clampRail, iconWidth } from "./pane-layout";
import { describeScenes, changeScene } from "./scene-service";
import { leaveScenes, sceneKey, type SceneWindow } from "./scene-presets";
import {
  activeSpace,
  visibleApps,
  activeKey,
  spacesKey,
  modeKey,
  controlKey,
  suspendedKey,
} from "./spaces";
import { belongsHere, isPrivate } from "./context";
import {
  forgetReturnTab,
  returnPoint,
  returnKey,
  validOrigin,
  type ReturnPoint,
} from "./space-return";
import {
  bindSound,
  clearSound,
  chooseFocus,
  setSource,
  soundModes,
  focusAvailable,
  pageName,
} from "./focus";
import { syncFocusAudio } from "./focus-audio";
import { getApps, socialApps, type AppLink } from "./apps";
import { assistantSite, assistantSites } from "./companion";
import {
  paneKey,
  type Action,
  type RailItem,
  type RailState,
  type Drawer,
} from "./pane-api";
import { menuTransition, windowMenuPlan, type Viewport } from "./window-menu";
import { resolveScene, resolveTone } from "./atmosphere";
import { readWeather, updateWeather, weatherKey } from "./weather";
import {
  playerInfo,
  stopPlayer,
  trackPlayer,
  pauseForMusic,
} from "./player-host";
import {
  services,
  appService,
  musicApp,
  serviceById,
  matchesService,
} from "./music-api";
import { mediaCommand, watchMusic } from "./music-host";
import { change, settings, validLink, type Settings } from "./settings";
import { panelKey } from "./side-panel";
import { surface, topSite, trackFrames, trustedUI } from "./frame";
import {
  clearPanelSessions,
  pageKeyboard,
  updatePanelTheme,
  trackGrid,
  toggleGridControl,
  isSpaceBoard,
  hideGrid,
  hideView,
  hasWindowMenu,
  hideWindowMenu,
  menuWidth,
  placeWindowMenu,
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
type Workspace = SceneWindow;
type Sender = chrome.runtime.MessageSender;
type Tab = chrome.tabs.Tab;
const session = sessionStore();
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
  url?.split(/[?#]/, 1)[0] === base + "index.html" ||
  (!!url && url.startsWith("chrome://") && menuTransition(url));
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
  const service = appService(id);
  if (service) return { ...service, id };
  if (!id.startsWith("pin-"))
    return assistantSite(id) ?? apps.find((app) => app.id === id);
  for (const entry of p.pins) {
    const candidate = await pin(entry.url, p).catch(() => undefined);
    if (candidate?.id === id) return candidate;
  }
}
function setDrawer(ws: Workspace, kind: Drawer | null, app?: string) {
  if (ws.music) {
    delete ws.music.quick;
    if (
      (ws.drawer === "music" || appService(ws.app)) &&
      kind !== "music" &&
      !appService(app) &&
      ws.music.mode === "player"
    )
      ws.music.mode = "hidden";
  }
  if (ws.drawer !== kind || ws.app !== app) chooseFocus(ws, "together");
  if (kind && kind !== "app") clearSound(ws);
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
let previousScene: number | undefined;
// Share the existing maintenance tick. No extra background timer, city
// lookup or remote update in an incognito-only or minimized session.
export async function refreshAmbience() {
  if (isPrivate) return;
  const p = await settings();
  if (p.sceneMode !== "time" && p.sceneMode !== "weather") {
    previousScene = undefined;
    return;
  }
  const visibleWindows = (
    await chrome.windows.getAll({ windowTypes: ["normal"] })
  ).filter((w) => belongsHere(w) && w.state !== "minimized");
  if (!visibleWindows.length) return;
  if (p.sceneMode === "weather") await updateWeather();
  const f =
    p.sceneMode === "weather" ? (await readWeather())?.forecast : undefined;
  const current = resolveScene(p.sceneMode, p.scene, f);
  if (current === previousScene) return;
  previousScene = current;
  for (const w of visibleWindows) if (w.id !== undefined) refresh(w.id);
}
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
    syncFocusAudio(owner),
    session.set({ [revKey(owner)]: crypto.randomUUID() }),
    ...tabs
      .filter(
        (t) =>
          t.id &&
          belongsHere(t) &&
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
  const forecast =
    p.sceneMode === "weather" ? (await readWeather())?.forecast : undefined;
  const tone = resolveTone(
    p.sceneMode,
    resolveScene(p.sceneMode, p.scene, forecast),
    p.menuTone,
  );
  // The Chromium side panel takes over the icons and apps. Keep the movie
  // on the visible page, without a duplicate rail or a second viewer.
  const audioPanel = ws.drawer === "music" || !!appService(ws.app);
  const video =
    showRail &&
    !hidden &&
    !native &&
    !surface(sender) &&
    tab &&
    visible(tab, active) &&
    (allowed || hosted[panelKey(owner)])
      ? await playerInfo(owner, p, tabs, tab)
      : undefined;
  const player = audioPanel ? undefined : video;
  const film = !!player && !player.floating;
  const attached = !!app && allowed && ws.drawer === "app";
  const focusEnabled =
    !audioPanel &&
    p.smartFocus &&
    allowed &&
    showRail &&
    !hidden &&
    !native &&
    !surface(sender) &&
    !player?.floating &&
    (attached || film) &&
    (!ws.drawer || attached);
  const mode = focusAvailable(ws.focus, film, attached) ? ws.focus : "together";
  const space = await activeSpace(owner);
  const spaceId = space?.id ?? "personal";
  const railApps = visibleApps(apps, space?.apps).map(item);
  const key = railPlanKey(spaceId);
  const custom = await profileOrPrivate().get([
    key,
    ...(isPrivate ? [privateWidthKey] : []),
    ...(ws.sceneRun ? [sceneKey(spaceId)] : []),
  ]);
  const railPx =
    isPrivate && typeof custom[privateWidthKey] === "number"
      ? clampRail(custom[privateWidthKey])
      : iconWidth(p.slimRail, p.railPx);
  const railPlan = normalizeRail(
    custom[key],
    railApps.map((a) => a.id),
  );
  const result: RailState = {
    role: allowed ? "site" : player ? "player" : "off",
    hidden,
    side,
    openSide,
    showRail: showRail && !externalIcons && (allowed || !player),
    slimRail: railPx === 34,
    railPx,
    spaceId,
    spaceName: space?.name ?? "Pessoal",
    sceneActive: !!ws.sceneRun,
    railPlan,
    expanded: railPlan.folders.some((f) => f.id === ws.expanded)
      ? ws.expanded
      : undefined,
    focusActive: !!ws.focus && p.smartFocus && !hidden && allowed && showRail,
    focus: focusEnabled
      ? {
          mode,
          page: pageName(tab?.url),
          app: attached ? app.name : undefined,
          player: film,
          canFollow:
            film &&
            !player.sourceHere &&
            !pair &&
            !!tab?.active &&
            browser(tab.url),
          follow: !!ws.followSound,
          listening:
            ws.soundPage === tab?.id && ws.soundPlayer === player?.id
              ? ws.listening
              : undefined,
        }
      : undefined,
    menuWidth:
      !native && allowed && showRail && !externalIcons
        ? menuWidth(owner)
        : undefined,
    tone,
    autoTone: p.menuTone === "auto",
    black: p.theme === "black",
    showPanel: showRail,
    apps: railApps,
    drawer:
      hidden || !allowed || (ws.drawer === "app" && !app)
        ? null
        : (ws.drawer ?? null),
    current: app ? item(app) : undefined,
    pair,
    pinned: ws.sceneRun?.pinned ?? p.panelPinned,
    width: ws.sceneRun?.width ?? p.panelWidth,
    music: ws.music,
    musicReturn:
      !!ws.music?.returnTab &&
      active?.id === ws.music.tab &&
      tabs.some(
        (t) => t.id === ws.music?.returnTab && belongsHere(t) && !t.discarded,
      ),
    heldVideo: audioPanel && !!video,
    player,
    ...viewInfo(owner, app?.id),
  };
  if (!native && !surface(sender))
    describeScenes(
      result,
      ws,
      p,
      custom[sceneKey(spaceId)],
      tab,
      topSite(sender),
    );
  return { result, app, tab, native };
}

async function run(
  owner: number,
  sender: Sender,
  a: Action,
  viewport?: Viewport,
) {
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
  if (a.type === "state") {
    if (
      viewport &&
      !native &&
      !surface(sender) &&
      tab?.id &&
      visible(
        tab,
        tabs.find((t) => t.active),
      ) &&
      (!result.pair || result.showPanel)
    ) {
      const zoom = await chrome.tabs.getZoom(tab.id).catch(() => 1);
      const plan = windowMenuPlan(result, viewport, zoom);
      result.menuWidth = await placeWindowMenu(owner, plan);
      if (viewport.suspended) hideView(owner, tab.id);
    }
    return result;
  }
  if (
    a.type === "place" &&
    !a.box &&
    !surface(sender) &&
    tab?.id &&
    app?.id === a.id
  ) {
    if (!hasWindowMenu(owner)) hideView(owner, tab.id);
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
    if (
      !app ||
      !["back", "forward", "reload", "home", "larger", "smaller"].includes(a.op)
    )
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
    case "music": {
      const m = (ws.music ??= { mode: "player" });
      if (ws.drawer === "music" || appService(ws.app)) {
        setDrawer(ws, null);
        m.mode = "hidden";
      } else if (m.provider && m.mode === "hidden" && !ws.hidden) {
        m.quick = !m.quick;
      } else {
        m.mode = "player";
        setDrawer(ws, "music");
      }
      break;
    }
    case "musicMode": {
      const m = ws.music;
      if (!m) break;
      if (a.mode === "dismiss") {
        delete m.quick;
        break;
      }
      if (!["player", "footer", "hidden", "end"].includes(a.mode)) break;
      if (a.mode === "player") setDrawer(ws, "music");
      else if (ws.drawer === "music" || appService(ws.app)) setDrawer(ws, null);
      delete m.quick;
      if (a.mode === "end") {
        await mediaCommand(owner, m, "pause").catch(ignore);
        delete ws.music;
      } else m.mode = a.mode;
      break;
    }
    case "musicBrowse": {
      const m = ws.music;
      const provider = serviceById(m?.provider);
      if (
        !m ||
        !provider ||
        a.provider !== provider.id ||
        ws.drawer !== "music" ||
        !(await trustedUI(sender))
      )
        return result;
      if (m.tab === undefined) {
        if (a.back) return result;
        // Reattach the cached service controller, even when it is paused.
        retryView(owner);
        setDrawer(ws, "app", musicApp(provider.id));
      } else {
        // Only use ids held by this window. Never pick another tab playing
        // the same service, or create a new one just to browse its library.
        const here = tabs.find((t) => t.active && belongsHere(t));
        const source = tabs.find((t) => t.id === m.tab && belongsHere(t));
        if (
          !here?.id ||
          !source?.id ||
          source.discarded ||
          source.pendingUrl ||
          !matchesService(provider, source.url)
        )
          throw Error("Reconecte a aba do serviço para navegar.");
        if (a.back) {
          const previous = tabs.find(
            (t) => t.id === m.returnTab && belongsHere(t) && !t.discarded,
          );
          if (here.id !== source.id || !previous?.id) return result;
          await chrome.tabs.update(previous.id, { active: true });
          delete m.returnTab;
        } else if (here.id !== source.id) {
          await chrome.tabs.update(source.id, { active: true });
          m.returnTab = here.id;
        }
      }
      break;
    }
    case "musicService": {
      const provider = serviceById(a.provider);
      if (
        !provider ||
        !["panel", "tab", "open"].includes(a.use) ||
        !(await trustedUI(sender))
      )
        return result;
      const playing = tabs
        .filter(
          (t) =>
            belongsHere(t) &&
            !t.pendingUrl &&
            !t.discarded &&
            matchesService(provider, t.url),
        )
        .sort(
          (a, b) =>
            Number(b.audible) - Number(a.audible) ||
            (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0),
        )[0];
      const panel =
        a.use === "panel" &&
        (await chrome.runtime.getPlatformInfo()).os === "win";
      let tab = panel ? undefined : playing?.id;
      if (!panel && !tab && a.use === "tab")
        throw Error("Abra o serviço nesta janela antes de conectar a aba.");
      if (!panel && !tab)
        tab = (
          await chrome.tabs.create({
            url: provider.url,
            windowId: owner,
            active: true,
          })
        ).id;
      else if (tab && a.use === "open")
        await chrome.tabs.update(tab, { active: true });
      if (!panel && !tab) throw Error("Não foi possível abrir o serviço.");
      if (
        ws.music?.provider &&
        (ws.music.provider !== provider.id || ws.music.tab !== tab)
      )
        await mediaCommand(owner, ws.music, "pause").catch(ignore);
      if (panel) retryView(owner);
      setDrawer(
        ws,
        panel ? "app" : "music",
        panel ? musicApp(provider.id) : undefined,
      );
      ws.music = {
        provider: provider.id,
        mode: "player",
        ...(tab ? { tab } : {}),
      };
      break;
    }
    case "scenes":
    case "selectScene":
    case "saveScene":
    case "deleteScene":
    case "sceneStage":
    case "sceneSound":
    case "sceneSwap": {
      await changeScene(a, result, ws, p, tab);
      if (ws.drawer === "app") retryView(owner);
      break;
    }
    case "railSize": {
      if (topSite(sender) || !Number.isFinite(a.width)) return result;
      const width = clampRail(a.width);
      if (isPrivate) await profileOrPrivate().set({ [privateWidthKey]: width });
      else {
        p.railPx = width;
        p.slimRail = width === 34;
        await change({ railPx: width, slimRail: p.slimRail });
      }
      break;
    }
    case "folder": {
      if (!result.railPlan?.folders.some((f) => f.id === a.id)) return result;
      if (ws.expanded === a.id) delete ws.expanded;
      else ws.expanded = a.id;
      break;
    }
    case "organize": {
      if (!result.spaceId || result.spaceId !== a.space)
        throw Error("O espaço mudou. Atualize a barra.");
      const key = railPlanKey(a.space);
      if (topSite(sender) && a.edit?.op !== "drop") return result;
      await navigator.locks.request("orla-rail:" + a.space, async () => {
        const store = profileOrPrivate();
        const [data, space, latest] = await Promise.all([
          store.get(key),
          activeSpace(owner),
          getApps(),
        ]);
        if ((space?.id ?? "personal") !== a.space)
          throw Error("O espaço mudou.");
        const ids = visibleApps(latest, space?.apps).map((x) => x.id);
        const next = editRail(data[key], ids, a.edit);
        if (a.edit.op === "reset") await store.remove(key);
        else await store.set({ [key]: next });
        if (a.edit.op === "create") ws.expanded = next.folders.at(-1)?.id;
        const edit = a.edit;
        if (
          edit.op === "drop" &&
          next.folders.some(
            (f) => f.id === edit.onto && f.items.includes(edit.id),
          )
        )
          ws.expanded = edit.onto;
        if (a.edit.op === "assign" && a.edit.folder)
          ws.expanded = a.edit.folder;
      });
      break;
    }
    case "focus": {
      const f = result.focus;
      if (a.mode === "together" && ws.sceneRun && !ws.focus && !ws.listening) {
        leaveScenes(ws);
        break;
      }
      if (
        a.mode !== "together" &&
        (!f ||
          !focusAvailable(a.mode, f.player, !!f.app) ||
          !(tab?.active || result.pair))
      )
        return result;
      if (a.mode === "together" && !ws.focus && !ws.listening) return result;
      if (f?.canFollow && result.player && tab?.id && a.mode !== "together")
        bindSound(ws, tab.id, result.player.id);
      chooseFocus(ws, a.mode);
      break;
    }
    case "focusSound": {
      if (
        !result.focus?.canFollow ||
        typeof a.value !== "boolean" ||
        !tab?.active ||
        !tab.id ||
        !result.player
      )
        return result;
      bindSound(ws, tab.id, result.player.id);
      ws.followSound = a.value;
      if (a.value) chooseFocus(ws, result.focus.mode);
      else ws.listening = ws.savedSound;
      break;
    }
    case "focusAudio": {
      if (
        !result.focus?.canFollow ||
        !soundModes.includes(a.value) ||
        !tab?.active ||
        !tab.id ||
        !result.player
      )
        return result;
      bindSound(ws, tab.id, result.player.id);
      setSource(ws, a.value);
      break;
    }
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
    case "companion": {
      // Only the top-level new tab can launch a catalog entry. Never accept
      // an arbitrary address or a chat message from a website.
      if (
        sender.frameId !== 0 ||
        !sender.tab ||
        !homepage(sender.url) ||
        !sender.url?.startsWith(base) ||
        !tab?.active
      )
        return result;
      const target = assistantSite(a.id);
      if (!target) throw Error("Escolha uma IA disponível.");
      if (!p.dock)
        throw Error(
          "Ative a barra lateral em Personalizar para abrir a conversa.",
        );
      if ((await chrome.runtime.getPlatformInfo()).os !== "win") {
        if (target.id !== "muse")
          throw Error("Este painel de IA precisa do Orla para Windows.");
        await showMuse(owner, ws);
      } else {
        retryView(owner);
        setDrawer(ws, "app", target.id);
      }
      break;
    }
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
      chooseFocus(ws, "together");
      if (ws.sceneRun?.active) {
        ws.sceneRun.pinned = !result.pinned;
        break;
      }
      p.panelPinned = !p.panelPinned;
      await change({ panelPinned: p.panelPinned });
      break;
    case "width":
      if (!Number.isFinite(a.width)) return result;
      chooseFocus(ws, "together");
      if (ws.sceneRun?.active) {
        ws.sceneRun.width = Math.max(300, Math.min(740, Math.round(a.width)));
        break;
      }
      p.panelWidth = Math.max(300, Math.min(740, Math.round(a.width)));
      await change({ panelWidth: p.panelWidth });
      break;
    case "spaces": {
      const url = base + "index.html#espacos";
      const existing = tabs.find(
        (t) =>
          (t.url === url && !t.pendingUrl) ||
          t.pendingUrl === url ||
          (!t.pendingUrl && isSpaceBoard(owner, t.id)),
      );
      const active = tabs.find((t) => t.active);
      if (!active?.id || !belongsHere(active)) return result;
      const reusable = (t: Tab) =>
        homepage(t.url) &&
        (t.splitViewId ?? -1) < 0 &&
        !t.url?.includes("#") &&
        (!t.pendingUrl || t.pendingUrl === t.url);
      const home = reusable(active) ? active : tabs.find(reusable);
      if (ws.sceneRun) leaveScenes(ws);
      setDrawer(ws, null);
      // Repeated clicks on the board must not replace the user's origin.
      if (existing?.id === active.id) break;
      let board = existing ?? home;
      if (board?.id)
        await chrome.tabs.update(
          board.id,
          existing ? { active: true } : { url, active: true },
        );
      else board = await chrome.tabs.create({ windowId: owner, url });
      if (
        board?.id &&
        board.windowId === owner &&
        (board.id === active.id || validOrigin(active, owner, board.id, url))
      ) {
        const point: ReturnPoint = {
          board: board.id,
          origin: active.id === board.id ? null : active.id,
        };
        await session.set({ [returnKey(owner)]: point });
      }
      break;
    }
    case "extensions": {
      const url = base + "index.html#extensions";
      const existing = tabs.find((t) => t.url === url);
      const active = tabs.find((t) => t.active);
      if (existing?.id) await chrome.tabs.update(existing.id, { active: true });
      else if (active?.id && homepage(active.url))
        await chrome.tabs.update(active.id, { url });
      else await chrome.tabs.create({ windowId: owner, url });
      return result;
    }
    case "home":
      if (!tab && !native) return result;
      // Return to an existing home if possible. Never spawn a new tab.
      setDrawer(ws, null);
      const home = tabs.find(
        (t) => homepage(t.url) && !t.url?.endsWith("#espacos"),
      );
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
    case "control":
      if (toggleGridControl(owner, tabs.find((t) => t.active)?.id)) {
        setDrawer(ws, null);
        break;
      }
      setDrawer(
        ws,
        ws.drawer === "control" && !result.hidden ? null : "control",
      );
      break;
    case "panel":
    case "notebook":
    case "divide":
    case "apps":
    case "shield":
    case "options":
    case "history":
      setDrawer(ws, ws.drawer === a.type && !result.hidden ? null : a.type);
      break;
    default:
      return result;
  }
  if (ws.hidden) {
    chooseFocus(ws, "together");
    clearSound(ws);
  }
  if (JSON.stringify(ws) !== before) {
    if (result.player && (ws.drawer === "music" || appService(ws.app)))
      await pauseForMusic(owner);
    if (a.type !== "music" && a.type !== "musicMode" && ws.music)
      delete ws.music.quick;
    if (ws.drawer !== "app" || ws.app !== app?.id || ws.hidden) hideView(owner);
    await save(owner, ws);
  }
  refresh(owner);
  if (
    a.type === "focus" ||
    a.type === "focusSound" ||
    a.type === "focusAudio" ||
    a.type === "spaces" ||
    a.type === "scenes" ||
    a.type === "selectScene" ||
    a.type === "saveScene" ||
    a.type === "deleteScene" ||
    a.type === "sceneSound" ||
    a.type === "sceneStage"
  )
    await syncFocusAudio(owner);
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
          !belongsHere(win) ||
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
            if (w.id === undefined || !belongsHere(w)) continue;
            const ws = await load(w.id);
            if (ws.drawer !== "app" && !ws.music) continue;
            if (ws.drawer === "app" || ws.drawer === "music")
              setDrawer(ws, null);
            delete ws.music;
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

async function handle(
  a: Action,
  sender: Sender,
  wanted?: number,
  viewport?: Viewport,
) {
  const site = topSite(sender);
  if (!site && !(await trustedUI(sender))) return;
  const owner = sender.tab?.windowId ?? wanted;
  if (
    owner === undefined ||
    !Number.isInteger(owner) ||
    owner < 0 ||
    (sender.tab && !belongsHere(sender.tab))
  )
    return;
  if (site && a.type === "fallback") {
    await chrome.sidePanel.open({ windowId: owner });
    a = { type: "state" };
  }
  const win = await chrome.windows.get(owner);
  if (!belongsHere(win) || win.type !== "normal") return;
  return locked(owner, () => run(owner, sender, a, viewport));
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
  const appearance =
    !!changes[weatherKey] ||
    (["theme", "sceneMode", "scene", "menuTone"] as const).some(
      (key) => prev?.[key] !== next?.[key],
    );
  const links =
    !!changes.apps || JSON.stringify(prev?.pins) !== JSON.stringify(next?.pins);
  if (
    !side &&
    !openSide &&
    !hidden &&
    !video &&
    !appearance &&
    !links &&
    !(
      [
        "dock",
        "panelWidth",
        "panelPinned",
        "slimRail",
        "railPx",
        "smartFocus",
      ] as const
    ).some((key) => prev?.[key] !== next?.[key])
  )
    return;
  const wins = await chrome.windows.getAll({ windowTypes: ["normal"] });
  const [p, apps] = await Promise.all([settings(), getApps()]);
  const ids = new Set(apps.map((x) => x.id));
  for (const assistant of assistantSites) ids.add(assistant.id);
  for (const service of services) ids.add(musicApp(service.id));
  if (links)
    for (const entry of p.pins) {
      const link = await pin(entry.url, p).catch(() => undefined);
      if (link) ids.add(link.id);
    }
  await Promise.allSettled(
    wins.map(async (win) => {
      const owner = win.id;
      if (!owner || !belongsHere(win)) return;
      if (appearance) updatePanelTheme(owner, p.theme);
      await locked(owner, async () => {
        const ws = await load(owner);
        const before = JSON.stringify(ws);
        if (side) delete ws.side;
        if (openSide) delete ws.openSide;
        if (hidden) delete ws.hidden;
        if (hidden || !p.smartFocus || !p.dock) {
          chooseFocus(ws, "together");
          clearSound(ws);
          if (!p.smartFocus) delete ws.followSound;
        }
        if (links) {
          pruneViews(owner, ids);
          if (ws.app && !ids.has(ws.app)) setDrawer(ws, null);
          if (ws.drawer === "muse" && !apps.some((a) => a.id === "muse"))
            setDrawer(ws, null);
        }
        if (!p.dock) {
          delete ws.sceneRun;
          delete ws.music;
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
      if (!tab.id || !belongsHere(tab) || tab.pendingUrl) return;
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
  watchMusic(load);
  trackPlayer(refresh, async (owner, split) => {
    if (!(await settings()).dock)
      throw Error("Ative a barra lateral nas preferências do Orla.");
    await locked(owner, async () => {
      const ws = await load(owner);
      ws.hidden = false;
      if (split) {
        setDrawer(ws, "divide");
        hideView(owner);
      } else if (ws.drawer === "music" || appService(ws.app)) {
        setDrawer(ws, null);
        if (ws.music?.provider) ws.music.mode = "footer";
        hideView(owner);
      } else if (ws.drawer === undefined) ws.drawer = null;
      if (!split && ws.sceneRun?.active) {
        const key = "player:" + owner;
        const ticket = (await session.get(key))[key] as
          { id?: string; tab?: number } | undefined;
        if (ticket?.id) {
          ws.sceneRun.player = ticket.id;
          ws.sceneRun.tab = ticket.tab;
          ws.sceneRun.stage = true;
        }
      }
      await save(owner, ws);
      refresh(owner);
    });
  });
  onPanelEvent(
    refresh,
    (owner) => {
      void locked(owner, async () => {
        const ws = await load(owner);
        setDrawer(ws, null);
        hideView(owner);
        await save(owner, ws);
        refresh(owner);
      }).catch(ignore);
    },
    (owner, command) => {
      // Only a button index from the displayed revision of our own menu can
      // invoke a command. No URL, script or target window comes from the host.
      void (async () => {
        const win = await chrome.windows.get(owner);
        if (
          !win.focused ||
          win.type !== "normal" ||
          !belongsHere(win) ||
          !hasWindowMenu(owner)
        )
          return;
        if (command.type === "closePlayer") {
          await stopPlayer(owner, true);
          return;
        }
        await locked(owner, () =>
          run(
            owner,
            { id: chrome.runtime.id, url: base + "rail.html" },
            command,
          ),
        );
      })().catch(() => refresh(owner));
    },
  );
  chrome.runtime.onInstalled.addListener(() => {
    void reconnectSites().catch(ignore);
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.cmd === "orla-page-focus") {
      pageKeyboard(sender);
      return;
    }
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
    handle(msg.action, sender, msg.owner, msg.viewport)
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
  trackGrid();
  chrome.windows.onRemoved.addListener((owner) => {
    stopViews(owner);
    void syncFocusAudio(owner, true).catch(ignore);
    void session.remove([
      paneKey(owner),
      revKey(owner),
      "nativeRail:" + owner,
      activeKey(owner),
      modeKey(owner),
      controlKey(owner),
      suspendedKey(owner),
      returnKey(owner),
    ]);
  });
  chrome.storage.local.onChanged.addListener((records) => {
    if (records.prefs || records.apps || records[weatherKey])
      void changes(records).catch(ignore);
  });
  profileOrPrivate().onChanged.addListener((records) => {
    if (isPrivate && records.apps) void changes(records).catch(ignore);
    if (
      records[spacesKey] ||
      records[privateWidthKey] ||
      Object.keys(records).some(
        (k) => k.startsWith(railPlanKey("")) || k.startsWith(sceneKey("")),
      )
    )
      void chrome.windows
        .getAll({ windowTypes: ["normal"] })
        .then((wins) => {
          for (const w of wins) if (w.id && belongsHere(w)) refresh(w.id);
        })
        .catch(ignore);
  });
  session.onChanged.addListener((records) => {
    for (const key of Object.keys(records)) {
      if (key.startsWith("player:")) {
        const owner = Number(key.slice(7));
        const { oldValue, newValue } = records[key] as {
          oldValue?: { id: string };
          newValue?: { id: string; floating: boolean };
        };
        if (!newValue || newValue.floating || oldValue?.id !== newValue.id) {
          void locked(owner, async () => {
            const ws = await load(owner);
            if (
              ws.focus ||
              ws.soundPlayer ||
              (!newValue && ws.sceneRun?.player === oldValue?.id && !!oldValue)
            ) {
              chooseFocus(ws, "together");
              clearSound(ws);
              if (
                !newValue &&
                ws.sceneRun?.player === oldValue?.id &&
                ws.sceneRun
              ) {
                delete ws.sceneRun.player;
                delete ws.sceneRun.tab;
              }
              await save(owner, ws);
            }
            refresh(owner);
          }).catch(ignore);
        }
      }
      if (key.startsWith("orla.activeSpace:")) {
        const owner = Number(key.split(":")[1]);
        void locked(owner, async () => {
          const ws = await load(owner);
          if (
            ws.sceneRun &&
            ws.sceneRun.space !== ((await activeSpace(owner))?.id ?? "personal")
          ) {
            leaveScenes(ws);
            hideView(owner);
            await save(owner, ws);
          }
          refresh(owner);
        }).catch(ignore);
      }
      if (key.startsWith("panelOpen:") || key.startsWith("nativeRail:")) {
        const owner = Number(key.split(":")[1]);
        hideWindowMenu(owner);
        hideView(owner);
        refresh(owner);
      }
    }
  });
  function suspendRestricted(tab: Tab) {
    const url = tab.pendingUrl || tab.url;
    if (!tab.active || !url || homepage(url) || menuTransition(url)) return;
    // Internal browser UI and other extensions have no Orla
    // viewport. Never cover a protected browser surface with a stale child.
    if (!browser(url)) {
      hideWindowMenu(tab.windowId);
      hideView(tab.windowId);
    }
  }
  chrome.tabs.onActivated.addListener(({ windowId, tabId }) => {
    hideGrid(windowId);
    if (!hasWindowMenu(windowId)) hideView(windowId);
    // Resolve the current active tab after rapid switches. A late response
    // for an old internal page must never hide the next site's toolbar.
    void chrome.tabs.get(tabId).then(suspendRestricted).catch(ignore);
    refresh(windowId);
  });
  chrome.tabs.onUpdated.addListener((id, detail, tab) => {
    if (detail.url && belongsHere(tab) && !homepage(detail.url)) {
      const owner = tab.windowId;
      void locked(owner, async () => {
        if ((await returnPoint(owner))?.board !== id) return;
        const current = await chrome.tabs.get(id);
        if (current.windowId === owner && !homepage(current.url))
          await session.remove(returnKey(owner));
      }).catch(ignore);
    }
    // A mute applied to a bare page belongs to that page, not to the
    // next document that happens to occupy the same tab.
    if (detail.status === "loading" && belongsHere(tab)) {
      const owner = tab.windowId;
      void locked(owner, async () => {
        const ws = await load(owner);
        if (ws.sceneRun?.tab === id && !ws.sceneRun.player) {
          delete ws.sceneRun.tab;
          await save(owner, ws);
          refresh(owner);
        }
      }).catch(ignore);
    }
    if (detail.status === "loading" || "splitViewId" in detail)
      hideGrid(tab.windowId, id);
    if (detail.status || detail.url) suspendRestricted(tab);
    if (
      (detail.status === "loading" && !hasWindowMenu(tab.windowId)) ||
      "splitViewId" in detail
    )
      hideView(tab.windowId, id);
    if (detail.status || "splitViewId" in detail) refresh(tab.windowId);
  });
  chrome.tabs.onMoved.addListener((_, info) => refresh(info.windowId));
  chrome.tabs.onRemoved.addListener((id, info) => {
    if (!info.isWindowClosing)
      void locked(info.windowId, () =>
        forgetReturnTab(info.windowId, id),
      ).catch(ignore);
    hideGrid(info.windowId, id, true);
    if (!hasWindowMenu(info.windowId)) hideView(info.windowId, id);
    if (!info.isWindowClosing) refresh(info.windowId);
  });
  chrome.tabs.onDetached.addListener((id, info) => {
    void locked(info.oldWindowId, () =>
      forgetReturnTab(info.oldWindowId, id),
    ).catch(ignore);
    hideGrid(info.oldWindowId, id, true);
    if (!hasWindowMenu(info.oldWindowId)) hideView(info.oldWindowId, id);
    refresh(info.oldWindowId);
  });
  chrome.tabs.onAttached.addListener((_, info) => refresh(info.newWindowId));
  chrome.windows.onFocusChanged.addListener((id) => {
    if (id >= 0) refresh(id);
  });
  chrome.commands.onCommand.addListener((cmd, activeTab) => {
    if (cmd === "toggle-rail" && activeTab && belongsHere(activeTab)) {
      const owner = activeTab.windowId;
      void locked(owner, async () => {
        const ws = await load(owner);
        ws.hidden = !(
          ws.hidden ??
          (browser(activeTab.url) && (await settings()).siteRailHidden)
        );
        if (ws.hidden) {
          chooseFocus(ws, "together");
          clearSound(ws);
          hideView(owner);
        }
        await save(owner, ws);
        refresh(owner);
      }).catch(ignore);
    }
  });
}
