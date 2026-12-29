import type { AppLink } from "./apps";
import type { BrowserControl, PageStatus } from "./pane-api";
import type { Box } from "./pane-layout";

type Link = {
  port: chrome.runtime.Port;
  capable: Promise<boolean>;
  finish: (ok: boolean) => void;
  response?: { type: string; finish: (ok: boolean) => void };
  tab?: number;
  id?: string;
  geometry?: string;
  seen: Set<string>;
  reports: Map<string, PageStatus>;
};
const links = new Map<number, Link>();
const failure = new Map<number, string>();
let refresh = (owner: number) => {};
let closed = (owner: number) => {};
export function onPanelEvent(
  changed: (id: number) => void,
  dismiss: (id: number) => void,
) {
  refresh = changed;
  closed = dismiss;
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
    const { viewProfile } = await chrome.storage.local.get("viewProfile");
    if (
      typeof viewProfile === "string" &&
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(viewProfile)
    )
      return viewProfile;
    const key = crypto.randomUUID();
    await chrome.storage.local.set({ viewProfile: key });
    return key;
  });
}
function fail(owner: number, reason: string) {
  const transport = links.get(owner);
  links.delete(owner);
  transport?.finish(false);
  transport?.response?.finish(false);
  transport?.port.disconnect();
  failure.set(owner, reason);
  refresh(owner);
}
async function start(owner: number) {
  if ((await chrome.runtime.getPlatformInfo()).os !== "win") {
    fail(owner, "platform");
    return;
  }
  const key = await profile();
  // The host is loaded only after a click. In MV3 a background worker
  // has no HWND. Bind the first message to the focused Orla window.
  if (!(await chrome.windows.get(owner)).focused) return;
  const port = chrome.runtime.connectNative("org.orla.painel");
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
    link.finish(false);
    link.response?.finish(false);
    void chrome.runtime.lastError;
    if (links.get(owner) === link) fail(owner, "missing");
  });
  port.onMessage.addListener((msg) => {
    if (links.get(owner) !== link) return;
    if (msg.type === "ready") {
      clearTimeout(timeout);
      link.finish(msg.sessionControl === 1);
      return;
    }
    if (link.response && link.response.type === msg.type) {
      link.response.finish(msg.type === "prepared" || msg.ok === true);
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
    if (msg.type === "hidden") {
      closed(owner);
      return;
    }
    if (msg.type === "status") {
      const report: PageStatus = {
        host: msg.host,
        loading: !!msg.loading,
        canBack: !!msg.canBack,
        error: msg.error || undefined,
        zoom: msg.zoom,
      };
      if (JSON.stringify(report) === JSON.stringify(link.reports.get(msg.id)))
        return;
      link.reports.set(msg.id, report);
      refresh(owner);
    }
  });
  port.postMessage({ op: "init", profile: key });
  return link;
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
  failure.delete(owner);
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
