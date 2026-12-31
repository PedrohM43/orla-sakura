import type { AppLink } from "./apps";
import {
  musicApp,
  type MusicId,
  type MusicCommand,
  type MusicData,
} from "./music-api";
import { isPrivate, belongsHere } from "./context";
import { profileOrPrivate } from "./session";
import { readSpaces } from "./spaces";
import { settings } from "./settings";
import type { BrowserControl, PageStatus } from "./pane-api";
import type { Box } from "./pane-layout";
import type { MenuCommand, MenuPlan } from "./window-menu";
declare const __ORLA_PANEL_NAME__: string;

type Link = {
  media?: Map<number, (data?: MusicData) => void>;
  port: chrome.runtime.Port;
  capable: Promise<boolean>;
  finish: (ok: boolean) => void;
  response?: { type: string; finish: (ok: boolean) => void };
  tab?: number;
  id?: string;
  geometry?: string;
  seen: Set<string>;
  reports: Map<string, PageStatus>;
  windowMenu?: boolean;
  plan?: MenuPlan;
  menuRevision?: number;
  shown?: boolean;
  menuFailed?: boolean;
  tiles?: boolean;
  gridMonitor?: boolean;
  gridCache?: boolean;
  enhanced?: boolean;
  board?: {
    client: chrome.runtime.Port;
    tab: number;
    loaded: Map<string, string>;
    lastSample?: number;
  };
};
const links = new Map<number, Link>();
const unavailable = new Set<number>();
const failure = new Map<number, string>();
let refresh = (owner: number) => {};
let closed = (owner: number) => {};
let invoke = (owner: number, command: MenuCommand) => {};
export function onPanelEvent(
  changed: (id: number) => void,
  dismiss: (id: number) => void,
  command: (id: number, action: MenuCommand) => void,
) {
  refresh = changed;
  closed = dismiss;
  invoke = command;
}
export function viewInfo(owner: number, id?: string) {
  const link = links.get(owner);
  const error = failure.get(owner);
  return {
    resting: Array.from(link?.seen || []).filter((x) => x !== id),
    status: id ? (error ? { error } : link?.reports.get(id)) : undefined,
  };
}
async function profile() {
  return navigator.locks.request("orla-view-profile", async () => {
    const { viewProfile } = await profileOrPrivate().get("viewProfile");
    if (
      typeof viewProfile === "string" &&
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(viewProfile)
    )
      return viewProfile;
    const key = crypto.randomUUID();
    await profileOrPrivate().set({ viewProfile: key });
    return key;
  });
}
function fail(owner: number, reason: string) {
  const transport = links.get(owner);
  links.delete(owner);
  transport?.finish(false);
  transport?.response?.finish(false);
  transport?.port.disconnect();
  if (transport?.id) failure.set(owner, reason);
  else unavailable.add(owner);
  refresh(owner);
}
async function start(owner: number, passive = false) {
  if ((await chrome.runtime.getPlatformInfo()).os !== "win") {
    unavailable.add(owner);
    if (!passive) {
      failure.set(owner, "platform");
      refresh(owner);
    }
    return;
  }
  // Bind only to the focused Orla window. The host's lightweight menu is
  // independent from WebView2, which starts only for a requested app.
  const window = await chrome.windows.get(owner);
  if (!window.focused || !belongsHere(window)) return;
  const [key, preferences] = await Promise.all([profile(), settings()]);
  const port = chrome.runtime.connectNative(
    typeof __ORLA_PANEL_NAME__ === "string"
      ? __ORLA_PANEL_NAME__
      : "org.orla.painel",
  );
  let finish!: (ok: boolean) => void;
  const capable = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  const link: Link = {
    port,
    capable,
    finish,
    seen: new Set(),
    reports: new Map(),
  };
  links.set(owner, link);
  const timeout = setTimeout(() => {
    if (links.get(owner) === link) fail(owner, "engine");
  }, 15000);
  port.onDisconnect.addListener(() => {
    clearTimeout(timeout);
    link.media?.forEach((finish) => finish());
    link.finish(false);
    link.response?.finish(false);
    void chrome.runtime.lastError;
    if (links.get(owner) === link) fail(owner, "missing");
  });
  port.onMessage.addListener((msg) => {
    if (links.get(owner) !== link) return;
    if (msg.type === "music") {
      link.media?.get(msg.serial)?.(msg.result ?? undefined);
      return;
    }
    if (msg.type === "ready") {
      clearTimeout(timeout);
      if (isPrivate && msg.inPrivate !== true) {
        fail(owner, "private");
        return;
      }
      link.finish(msg.sessionControl === 1);
      link.windowMenu = msg.windowMenu === 1;
      link.tiles = msg.grid === 1;
      link.gridMonitor = msg.gridMonitor === 1;
      link.gridCache = msg.gridCache === 1;
      link.enhanced = msg.panelVersion >= 2;
      if (link.windowMenu) refresh(owner);
      return;
    }
    if (
      msg.type === "menuShown" &&
      msg.revision === link.menuRevision &&
      link.plan
    ) {
      const changed = link.shown !== msg.ok;
      link.shown = msg.ok === true;
      if (!link.shown) link.menuFailed = true;
      if (changed) refresh(owner);
      return;
    }
    if (
      (msg.type === "menuAction" || msg.type === "menuDrop") &&
      link.shown &&
      link.plan &&
      link.menuRevision === msg.revision &&
      Number.isInteger(msg.index)
    ) {
      if (msg.type === "menuDrop") {
        const { space, dragIds } = link.plan;
        const id = dragIds?.[msg.index];
        const onto = Number.isInteger(msg.onto)
          ? dragIds?.[msg.onto]
          : undefined;
        if (space && id && onto && id !== onto)
          invoke(owner, {
            type: "organize",
            edit: { op: "drop", id, onto },
            space,
          });
        return;
      }
      const action = link.plan.actions[msg.index];
      if (action)
        invoke(
          owner,
          msg.edit === true
            ? action.type === "spaces"
              ? { type: "scenes" }
              : { type: "apps" }
            : action,
        );
      return;
    }
    if (link.response && link.response.type === msg.type) {
      link.response.finish(msg.type === "prepared" || msg.ok === true);
      return;
    }
    if (msg.type === "gridUsage" && !isPrivate && link.gridMonitor) {
      if (Array.isArray(msg.rows))
        link.board?.client.postMessage({ usage: msg.rows });
      return;
    }
    if (msg.type === "tile") {
      link.board?.client.postMessage({ slot: msg.slot, report: msg.report });
      return;
    }
    if (msg.type === "error") {
      fail(owner, msg.code || "engine");
      return;
    }
    if (msg.type === "evicted" && msg.id) {
      link.seen.delete(msg.id);
      link.reports.delete(msg.id);
      refresh(owner);
      return;
    }
    if (msg.id !== link.id || !msg.id) return;
    if (msg.type === "focusEscape") {
      invoke(owner, { type: "focus", mode: "together" });
      return;
    }
    if (msg.type === "hidden") {
      closed(owner);
      return;
    }
    if (msg.type === "status") {
      const report: PageStatus = {
        host: msg.host,
        loading: !!msg.loading,
        canBack: !!msg.canBack,
        canForward: !!msg.canForward,
        subview: !!msg.subview,
        error: msg.error || undefined,
        zoom: msg.zoom,
      };
      if (JSON.stringify(report) === JSON.stringify(link.reports.get(msg.id)))
        return;
      link.reports.set(msg.id, report);
      refresh(owner);
    }
  });
  port.postMessage({
    op: "init",
    profile: key,
    theme: preferences.theme,
    ...(isPrivate ? { inPrivate: true } : {}),
  });
  if (isPrivate && !(await capable)) return;
  return link;
}

export function hasWindowMenu(owner: number) {
  return !!links.get(owner)?.shown;
}
export function updatePanelTheme(owner: number, theme: string) {
  const link = links.get(owner);
  if (link?.enhanced) link.port.postMessage({ op: "theme", theme });
}
export function pageKeyboard(sender: chrome.runtime.MessageSender) {
  const tab = sender.tab;
  if (sender.id !== chrome.runtime.id || !tab?.active || !belongsHere(tab))
    return;
  const link = links.get(tab.windowId);
  if (!link?.enhanced || (!link.id && !link.board && !link.shown)) return;
  try {
    link.port.postMessage({ op: "pageFocus" });
  } catch {
    /* closing */
  }
}
export function menuWidth(owner: number) {
  const link = links.get(owner);
  if (link?.shown) return link.plan?.width;
}
export function hideWindowMenu(owner: number) {
  const link = links.get(owner);
  if (!link?.plan) return;
  link.plan = undefined;
  link.shown = false;
  try {
    link.port.postMessage({ op: "hideMenu" });
  } catch {
    fail(owner, "missing");
  }
}
export async function placeWindowMenu(
  owner: number,
  plan: MenuPlan | undefined,
) {
  if (!plan) {
    hideWindowMenu(owner);
    return;
  }
  if (unavailable.has(owner) || failure.has(owner)) return;
  try {
    const link = links.get(owner) ?? (await start(owner, true));
    if (!link?.windowMenu || link.menuFailed) return;
    if (JSON.stringify(plan) !== JSON.stringify(link.plan)) {
      link.plan = plan;
      link.menuRevision = (link.menuRevision || 0) + 1;
      const { box, buttons, base, accent } = plan;
      link.port.postMessage({
        op: "menu",
        revision: link.menuRevision,
        box,
        buttons,
        base,
        accent,
      });
    }
    return link.shown ? plan.width : undefined;
  } catch {
    fail(owner, "missing");
  }
}

export async function placeView(
  owner: number,
  tab: number,
  app: AppLink,
  box: Box,
) {
  if (failure.has(owner)) return;
  try {
    const link = links.get(owner) ?? (await start(owner));
    if (!link) return;
    if (isPrivate && (!(await link.capable) || links.get(owner) !== link))
      return;
    const geometry = JSON.stringify(box);
    if (link.id !== app.id) {
      link.port.postMessage({ op: "show", id: app.id, url: app.url, box });
      link.seen.add(app.id);
      link.id = app.id;
    } else if (link.geometry !== geometry) {
      link.port.postMessage({ op: "layout", id: app.id, box });
    }
    link.tab = tab;
    link.geometry = geometry;
  } catch {
    failure.set(owner, "missing");
    fail(owner, "missing");
  }
}
export function hideView(owner: number, tab?: number) {
  const link = links.get(owner);
  if (!link?.id || (tab !== undefined && link.tab !== tab)) return;
  link.id = undefined;
  link.tab = undefined;
  link.geometry = undefined;
  try {
    link.port.postMessage({ op: "hide" });
  } catch {
    fail(owner, "missing");
  }
}
export function retryView(owner: number) {
  unavailable.delete(owner);
  failure.delete(owner);
}
let serial = 0;
export async function nativeMusic(
  owner: number,
  provider: MusicId,
  command: MusicCommand,
  value = 0,
) {
  const link = links.get(owner);
  const id = musicApp(provider);
  if (!link?.enhanced || !link.seen.has(id)) return;
  const sequence = (serial = (serial + 1) % 0x7fffffff);
  const replies = (link.media ??= new Map());
  if (replies.size >= 5) return;
  return new Promise<MusicData | undefined>((resolve) => {
    const finish = (data?: MusicData) => {
      clearTimeout(timer);
      replies.delete(sequence);
      resolve(data);
    };
    const timer = setTimeout(finish, 2400);
    replies.set(sequence, finish);
    try {
      link.port.postMessage({
        op: "music",
        id,
        serial: sequence,
        command,
        value,
      });
    } catch {
      finish();
    }
  });
}
export function navigateView(owner: number, id: string, op: BrowserControl) {
  const link = links.get(owner);
  if (link?.id !== id) return;
  try {
    link.port.postMessage({ op, id });
  } catch {
    fail(owner, "missing");
  }
}
export function pruneViews(owner: number, ids: Set<string>) {
  const link = links.get(owner);
  if (!link) return;
  for (const id of link.seen)
    if (!ids.has(id)) {
      if (link.id === id) hideView(owner);
      link.seen.delete(id);
      link.reports.delete(id);
      try {
        link.port.postMessage({ op: "forget", id });
      } catch {
        fail(owner, "missing");
        return;
      }
    }
}
export function stopViews(owner: number) {
  unavailable.delete(owner);
  failure.delete(owner);
  const link = links.get(owner);
  links.delete(owner);
  if (link) {
    link.finish(false);
    link.response?.finish(false);
    try {
      link.port.postMessage({ op: "close" });
    } catch {}
    link.port.disconnect();
  }
}

function sessionCommand(link: Link, op: "prepareClear" | "clearSessions") {
  return new Promise<boolean>((resolve) => {
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      link.response = undefined;
      resolve(ok);
    };
    const timer = setTimeout(
      () => finish(false),
      op === "prepareClear" ? 8000 : 30000,
    );
    link.response = {
      type: op === "prepareClear" ? "prepared" : "sessionsCleared",
      finish,
    };
    try {
      link.port.postMessage({ op });
    } catch {
      finish(false);
    }
  });
}

// Called only from the confirmed extension UI while holding the exclusive
// lock shared with every placement. All windows use the same WebView2 profile.
export async function clearPanelSessions(
  owner: number,
  closeDrawers: () => Promise<void>,
) {
  const error =
    "Não foi possível confirmar a limpeza. Confira se o painel desta versão está registrado e tente novamente.";
  let leader: Link | undefined;
  try {
    retryView(owner);
    leader = links.get(owner) ?? (await start(owner));
  } catch {
    fail(owner, "missing");
  }
  if (!leader) throw Error(error);
  const current = Array.from(links);
  const ready = await Promise.all(current.map(([, link]) => link.capable));
  if (!ready.every(Boolean))
    throw Error(
      "Atualize o painel do Orla e confira o registro desta instalação para encerrar as sessões.",
    );
  try {
    await closeDrawers();
    const closedAll = await Promise.all(
      current.map(([, link]) => sessionCommand(link, "prepareClear")),
    );
    if (
      !closedAll.every(Boolean) ||
      links.get(owner) !== leader ||
      !(await sessionCommand(leader, "clearSessions"))
    )
      throw Error(error);
  } finally {
    for (const [id, link] of current) {
      if (links.get(id) === link) stopViews(id);
      refresh(id);
    }
  }
}

// This port is private to the top-level extension document. A web page,
// including its embedded rail, cannot choose the host, window or URLs.
export function hideGrid(owner: number, tab?: number, dispose = false) {
  const link = links.get(owner);
  if (!link?.board || (tab !== undefined && link.board.tab !== tab)) return;
  try {
    link.port.postMessage({ op: dispose ? "closeGrid" : "hideGrid" });
  } catch {}
  if (dispose) delete link.board;
}

// A new-tab override can have a chrome://newtab address in tabs.query.
// Route to the authenticated document, never infer its UI from that address.
const boards = new Map<
  number,
  { owner: number; client: chrome.runtime.Port }
>();
export function isSpaceBoard(owner: number, id?: number) {
  return id !== undefined && boards.get(id)?.owner === owner;
}
export function toggleGridControl(owner: number, id?: number) {
  const board = id !== undefined ? boards.get(id) : undefined;
  if (!board || board.owner !== owner) return false;
  try {
    board.client.postMessage({ toggleControl: true });
    return true;
  } catch {
    return false;
  }
}
export function trackGrid() {
  chrome.runtime.onConnect.addListener((client) => {
    if (client.name !== "orla-space-grid") return;
    const sender = client.sender,
      tab = sender?.tab;
    if (
      !tab?.id ||
      !belongsHere(tab) ||
      sender?.frameId !== 0 ||
      sender.id !== chrome.runtime.id ||
      sender.url?.split("#")[0] !== chrome.runtime.getURL("index.html")
    ) {
      client.disconnect();
      return;
    }
    const owner = tab.windowId,
      id = tab.id;
    boards.set(id, { owner, client });
    let alive = true,
      revision = 0;
    client.onDisconnect.addListener(() => {
      if (boards.get(id)?.client === client) boards.delete(id);
      alive = false;
      if (links.get(owner)?.board?.client === client) hideGrid(owner, id, true);
    });
    client.onMessage.addListener((request) => {
      // A sample must not supersede an in-flight layout or navigation.
      if (request?.sample === true) {
        const link = links.get(owner),
          board = link?.board;
        if (
          isPrivate ||
          !link?.gridMonitor ||
          !board ||
          board.client !== client ||
          Date.now() - (board.lastSample ?? 0) < 800
        )
          return;
        board.lastSample = Date.now();
        void Promise.all([
          chrome.tabs.get(id),
          settings(),
          chrome.permissions.contains({ permissions: ["processes"] }),
        ])
          .then(([tab, p, permitted]) => {
            if (
              alive &&
              tab.active &&
              belongsHere(tab) &&
              tab.windowId === owner &&
              link.board === board &&
              p.monitor &&
              permitted
            )
              link.port.postMessage({ op: "measureGrid" });
          })
          .catch(() => {});
        return;
      }
      const seq = ++revision;
      const send = (data: unknown) => {
        if (alive) client.postMessage(data);
      };
      const update = async () => {
        if (!alive || seq !== revision) return;
        if (request.hide || request.close) {
          if (links.get(owner)?.board?.client === client)
            hideGrid(owner, id, request.close === true);
          return;
        }
        const data = await readSpaces();
        const space = data.list.find((s) => s.id === request.space);
        if (
          !space ||
          !Array.isArray(request.boxes) ||
          request.boxes.length !== 4
        )
          return;
        const needed = space.slots.some((s) => s.type === "site");
        if (!needed && links.get(owner)?.board?.client !== client) return;
        const link = links.get(owner) ?? (await start(owner));
        if (!link || !(await link.capable) || !link.tiles) {
          send({
            error:
              "O painel de Espaços para Windows não está disponível. Confira o registro da prévia.",
          });
          return;
        }
        const current = await chrome.tabs.get(id);
        if (
          !alive ||
          links.get(owner) !== link ||
          seq !== revision ||
          !current.active ||
          current.windowId !== owner ||
          !belongsHere(current)
        )
          return;
        if ((current.splitViewId ?? -1) >= 0) {
          hideGrid(owner, id);
          send({
            error: "Desfaça a divisão das abas do Chromium para usar a grade.",
          });
          return;
        }
        if (link.board && link.board.client !== client)
          hideGrid(owner, undefined, true);
        const board = (link.board ??= {
          client,
          tab: id,
          loaded: new Map<string, string>(),
        });
        // Only retain controllers whose original address is still saved in
        // this profile. Never start a hidden page just to keep a layout.
        const valid = new Map<string, string>();
        for (const entry of data.list)
          entry.slots.forEach((s, i) => {
            if (s.url) valid.set("space-" + entry.id + "-" + i, s.url);
          });
        let trim = false;
        for (const [key, url] of board.loaded)
          if (valid.get(key) !== url) {
            board.loaded.delete(key);
            trim = true;
          }
        if (trim && link.gridCache)
          link.port.postMessage({
            op: "trimGrid",
            keep: [...board.loaded.keys()],
          });
        const post = (slot: number, body: object) =>
          link.port.postMessage({ op: "tile", slot, body });
        for (let i = 0; i < 4; i++) {
          const url = space.slots[i].url;
          const box = request.boxes[i] as Box | undefined;
          if (!url) {
            post(i, { op: link.gridCache ? "hide" : "release" });
            continue;
          }
          if (!box || !space.order.slice(0, space.layout).includes(i)) {
            post(i, { op: "hide" });
            continue;
          }
          const { vw, vh, x, y, w, h } = box;
          if (
            ![vw, vh, x, y, w, h].every(Number.isInteger) ||
            vw < 100 ||
            vh < 100 ||
            vw > 32768 ||
            vh > 32768 ||
            x < 0 ||
            y < 20 ||
            w < 100 ||
            w > 5000 ||
            h < 60 ||
            x + w > vw + 1 ||
            y + h > vh + 1
          ) {
            post(i, { op: "hide" });
            continue;
          }
          const key = "space-" + space.id + "-" + i;
          board.loaded.set(key, url);
          post(i, {
            op: "show",
            id: key,
            url,
            box: { vw, vh, x, y, w, h, right: false, pair: false, outside: 0 },
          });
          if (
            request.slot === i &&
            ["back", "reload", "home"].includes(request.op)
          )
            post(i, { op: request.op, id: key });
        }
        if (link.gridCache)
          link.port.postMessage({
            op: "economyGrid",
            active: space.mode === "saving",
          });
        send({ ok: true });
      };
      void navigator.locks
        .request("orla-views", { mode: "shared" }, () =>
          navigator.locks.request("orla-drawer-" + owner, update),
        )
        .catch(() => {
          if (alive)
            send({ error: "Não foi possível iniciar a grade desta janela." });
        });
    });
  });
}
