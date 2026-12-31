import { sessionStore } from "./session";
import {
  dockSource,
  restoreSource,
  sourceInWindow,
  type MediaSeat,
} from "./media-tab";
import { belongsHere } from "./context";
import { topSite, trustedUI } from "./frame";
import { downloadFile, trackVideoDownloads } from "./video-downloads";
import { requestStream, trackVideoQueue } from "./video-queue";
import { videoOfflineError } from "./video-job-api";
import { youtubeItem, youtubePage } from "./video-site";
import { change, settings, type Settings } from "./settings";
import {
  corners,
  playerKey as key,
  receiverName,
  sourceName,
  type PlayerInfo,
  type PlayerAction,
  momentLimit,
  type Corner,
} from "./player-api";

type Sender = chrome.runtime.MessageSender;
type Tab = chrome.tabs.Tab;
type Port = chrome.runtime.Port;
type Ticket = {
  id: string;
  tab: number;
  frame: number;
  document: string;
  seat?: MediaSeat;
  moments?: number[];
  momentNames?: Record<number, string>;
  floating: boolean;
  corner: Corner;
  large: boolean;
};
const session = sessionStore();
const marker = (tab: number) => "player-owner:" + tab;
const seatKey = (win: number) => "player-seat:" + win;
const base = chrome.runtime.getURL("");
const eligible = (tab: Tab) =>
  !!tab.id &&
  belongsHere(tab) &&
  (/^https?:\/\//.test(tab.url || "") ||
    tab.url?.startsWith(base + "index.html") ||
    tab.url?.startsWith("chrome://newtab"));
const ticket = async (owner: number): Promise<Ticket | undefined> =>
  (await session.get(key(owner)))[key(owner)] as Ticket | undefined;
const lock = <T>(owner: number, f: () => Promise<T>) =>
  navigator.locks.request("orla-media-" + owner, f);
const ignore = () => {};
let refresh: (owner: number) => void = ignore;
const links = new Map<
  number,
  { id: string; stop: (handoff?: boolean) => void }
>();
const gone = "A aba de origem não está mais disponível.";
const validSender = (s: Sender) =>
  s.id === chrome.runtime.id &&
  !!s.tab?.id &&
  belongsHere(s.tab) &&
  !!s.documentId &&
  s.frameId !== undefined &&
  /^https?:\/\//.test(s.url || "");
const receiver = async (s: Sender) =>
  topSite(s) ||
  ((s.frameId ?? 0) === 0 &&
    !!s.tab?.id &&
    s.url?.split(/[?#]/)[0] === base + "index.html" &&
    (await trustedUI(s)));
function visible(tab: Tab, tabs: Tab[]) {
  return (
    tab.active ||
    ((tab.splitViewId ?? -1) >= 0 &&
      tabs.some((t) => t.active && t.splitViewId === tab.splitViewId))
  );
}
// A URL may point at an ordinary website while the tab actually contains
// the built-in PDF viewer or a page where Chromium disallows extensions.
// Only return to a recent tab that can display the movie.
async function destination(tabs: Tab[], source: number) {
  const candidates = tabs
    .filter(
      (t) =>
        t.id !== source &&
        eligible(t) &&
        !t.discarded &&
        !t.frozen &&
        !t.pendingUrl,
    )
    .sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), 250);
  });
  try {
    for (const tab of candidates) {
      if (!/^https?:/.test(tab.url || "")) return tab;
      const reply = await Promise.race([
        deadline,
        chrome.tabs
          .sendMessage(tab.id!, { cmd: "orla-player-surface" }, { frameId: 0 })
          .catch(() => undefined),
      ]);
      if (reply === null) break;
      if (reply?.available) return tab;
    }
  } finally {
    clearTimeout(timer);
  }
}
export async function playerInfo(
  owner: number,
  p: Settings,
  tabs: Tab[],
  current?: Tab,
): Promise<PlayerInfo | undefined> {
  if (!current || !belongsHere(current) || !p.dock) return;
  const item = await ticket(owner);
  if (!item) return;
  const source = await sourceInWindow(tabs, item.tab, item.seat);
  if (!source) return;
  return {
    ...p.player,
    id: item.id,
    corner: item.corner,
    floating: item.floating,
    large: item.large,
    sourceHere: current.id === item.tab,
    sourceTitle: item.seat
      ? (source.title || "YouTube")
          .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ")
          .replace(/\s*[-·]\s*YouTube$/i, "")
          .slice(0, 160) || "YouTube"
      : undefined,
    moments: item.moments,
    momentNames: item.momentNames,
    pages: p.player.tabs
      ? tabs
          .filter(eligible)
          .sort((a, b) => a.index - b.index)
          .map((t) => ({
            id: t.id!,
            title: (t.title || "Página")
              .replace(/[\x00-\x1f\x7f]/g, " ")
              .slice(0, 140),
            active: !!t.active,
            source: t.id === item.tab,
          }))
      : undefined,
  };
}
async function unbind(
  owner: number,
  item: Ticket,
  pause: boolean,
  closing = false,
) {
  const link = links.get(owner);
  if (link?.id === item.id) link.stop();
  await session.remove([
    key(owner),
    marker(item.tab),
    ...(item.seat ? [seatKey(item.seat.window)] : []),
  ]);
  await chrome.tabs
    .sendMessage(
      item.tab,
      { cmd: "orla-video-release", id: item.id, pause },
      { documentId: item.document },
    )
    .catch(ignore);
  if (item.seat) await restoreSource(owner, item.tab, item.seat, closing);
  refresh(owner);
}
async function endIf(owner: number, id: string) {
  await lock(owner, async () => {
    const live = await ticket(owner);
    if (live?.id === id) await unbind(owner, live, false);
  });
}
export async function pauseForMusic(owner: number) {
  const item = await ticket(owner);
  if (item)
    await chrome.tabs
      .sendMessage(
        item.tab,
        { cmd: "orla-video-pause", id: item.id },
        { documentId: item.document },
      )
      .catch(ignore);
}
export async function stopPlayer(owner: number, pause = false) {
  return lock(owner, async () => {
    const live = await ticket(owner);
    if (live) await unbind(owner, live, pause);
  });
}
async function start(
  sender: Sender,
  id: string,
  reveal: (owner: number, split: boolean) => Promise<void>,
  stay = false,
) {
  if (!validSender(sender) || !/^[a-f0-9]{32}$/.test(id)) throw Error(gone);
  const owner = sender.tab!.windowId,
    source = sender.tab!.id!;
  const win = await chrome.windows.get(owner);
  if (win.type !== "normal" || !belongsHere(win))
    throw Error("Use uma janela do Orla no mesmo modo de navegação.");
  if (!(await settings()).dock)
    throw Error("Ative a barra lateral nas preferências do Orla.");
  await lock(owner, async () => {
    const tabs = await chrome.tabs.query({ windowId: owner });
    const origin = tabs.find((t) => t.id === source);
    if (!origin || !visible(origin, tabs)) throw Error(gone);
    const ack = await chrome.tabs.sendMessage(
      source,
      { cmd: "orla-video-ready", id },
      { documentId: sender.documentId },
    );
    if (!ack?.ready) throw Error(gone);
    const old = await ticket(owner);
    if (stay && old) throw Error("O Player já está aberto nesta janela.");
    if (old && old.id !== id)
      await unbind(
        owner,
        old,
        old.tab !== source || old.document !== sender.documentId,
      );
    const item: Ticket = {
      id,
      tab: source,
      frame: sender.frameId!,
      document: sender.documentId!,
      floating: false,
      large: false,
      corner: "tr",
    };
    await session.set({ [key(owner)]: item, [marker(source)]: owner });
  });
  // Never keep the player lock while entering the drawer lock.
  try {
    await reveal(owner, false);
  } catch (error) {
    await endIf(owner, id);
    throw error;
  }
  const tabs = await chrome.tabs.query({ windowId: owner });
  const origin = tabs.find((t) => t.id === source);
  if (!stay && origin?.active && (origin.splitViewId ?? -1) < 0) {
    const youtube =
      !!origin.url && youtubePage(new URL(origin.url)) && sender.frameId === 0;
    const previous =
      (await destination(tabs, source)) ??
      (youtube
        ? await chrome.tabs
            .create({ windowId: owner, active: true, url: base + "index.html" })
            .catch(() => undefined)
        : undefined);
    if (previous?.id) {
      const [live, current, next] = await Promise.all([
        ticket(owner),
        chrome.tabs.get(source).catch(() => undefined),
        chrome.tabs.get(previous.id).catch(() => undefined),
      ]);
      if (
        live?.id === id &&
        current &&
        (current.active || next?.active) &&
        current.windowId === owner &&
        (current.splitViewId ?? -1) < 0 &&
        next?.windowId === owner &&
        ((next.url === previous.url && !next.pendingUrl) || next.active)
      ) {
        await chrome.tabs.update(previous.id, { active: true }).catch(ignore);
      }
    }
    if (youtube)
      await lock(owner, async () => {
        const live = await ticket(owner);
        if (!live || live.id !== id || live.seat) return;
        const tab = await chrome.tabs.get(source).catch(() => undefined);
        if (
          !tab?.url ||
          tab.windowId !== owner ||
          !youtubePage(new URL(tab.url))
        )
          return;
        const seat = await dockSource(tab).catch(() => undefined);
        if (!seat) return;
        try {
          live.seat = seat;
          await session.set({
            [key(owner)]: live,
            [seatKey(seat.window)]: owner,
          });
        } catch {
          await restoreSource(owner, source, seat);
        }
      });
  }
  refresh(owner);
}
async function act(sender: Sender, id: string, a: PlayerAction) {
  if (!a || !(await receiver(sender))) throw Error(gone);
  const owner = sender.tab!.windowId;
  return lock(owner, async () => {
    const [item, tabs] = await Promise.all([
      ticket(owner),
      chrome.tabs.query({ windowId: owner }),
    ]);
    const current = tabs.find((t) => t.id === sender.tab?.id);
    if (!item || item.id !== id || !current || !visible(current, tabs))
      throw Error(gone);
    switch (a.kind) {
      case "close":
      case "split":
      case "return":
        await unbind(owner, item, a.kind === "close");
        if (
          a.kind !== "close" &&
          (await chrome.tabs.get(item.tab).catch(() => undefined))?.windowId ===
            owner
        )
          await chrome.tabs.update(item.tab, { active: true });
        return;
      case "mark":
      case "unmark": {
        // Markers belong to this live Player ticket only. A new video,
        // closing the player or a browser restart discards the list.
        if (!Number.isSafeInteger(a.at) || a.at < 0) return;
        const times = new Set(item.moments);
        if (a.kind === "mark") {
          if (times.has(a.at)) return;
          if (times.size >= momentLimit)
            throw Error("Remova uma marca antes de adicionar outra.");
          times.add(a.at);
        } else {
          times.delete(a.at);
          if (item.momentNames) delete item.momentNames[a.at];
        }
        item.moments = [...times].sort((x, y) => x - y);
        break;
      }
      case "nameMoment": {
        if (!item.moments?.includes(a.at) || typeof a.label !== "string")
          return;
        const name = a.label.trim().replace(/\s+/g, " ");
        if (
          name.length > 48 ||
          /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)
        )
          throw Error("Use um título de até 48 caracteres.");
        const labels = (item.momentNames ??= {});
        if (name) labels[a.at] = name;
        else delete labels[a.at];
        break;
      }
      case "float":
        item.floating = !item.floating;
        break;
      case "size":
        item.large = !item.large;
        break;
      case "corner":
        if (!corners.includes(a.corner)) return;
        item.corner = a.corner;
        break;
      case "preference": {
        if (
          !["tabs", "minimal", "chapters"].includes(a.key) ||
          typeof a.value !== "boolean"
        )
          return;
        await change((p) => ({ player: { ...p.player, [a.key]: a.value } }));
        if (a.value && a.key !== "minimal") item.floating = false;
        break;
      }
      case "tab": {
        const target = tabs.find((t) => t.id === a.tab && eligible(t));
        if (target?.id && (await settings()).player.tabs)
          await chrome.tabs.update(target.id, { active: true });
        return;
      }
      default:
        return;
    }
    await session.set({ [key(owner)]: item });
    refresh(owner);
  });
}

// One visible receiver per normal window. Each picture is requested by the
// renderer and goes only to that port, never to a broadcast or storage.
async function connect(view: Port, dead: () => boolean) {
  const sender = view.sender;
  if (!sender || !(await receiver(sender))) throw Error(gone);
  const owner = sender.tab!.windowId;
  const [item, tabs] = await Promise.all([
    ticket(owner),
    chrome.tabs.query({ windowId: owner }),
  ]);
  const current = tabs.find((t) => t.id === sender.tab!.id);
  if (
    !item ||
    view.name !== receiverName + item.id ||
    !current ||
    !visible(current, tabs) ||
    !(await sourceInWindow(tabs, item.tab, item.seat))
  )
    throw Error(gone);
  if (dead()) return;
  const source = chrome.tabs.connect(item.tab, {
    documentId: item.document,
    name: sourceName + item.id,
  });
  let stopped = false,
    ready = false,
    waiting = false;
  const stop = (handoff = false) => {
    if (stopped) return;
    stopped = true;
    if (links.get(owner)?.stop === stop) links.delete(owner);
    // Chromium can keep the outgoing tab visible. Let it release the last
    // frame without retrying the port now owned by the incoming tab.
    if (handoff) {
      try {
        view.postMessage({ kind: "handoff" });
      } catch {}
    }
    try {
      view.disconnect();
    } catch {}
    try {
      source.disconnect();
    } catch {}
  };
  links.get(owner)?.stop(true);
  links.set(owner, { id: item.id, stop });
  view.onDisconnect.addListener(() => stop());
  source.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    if (stopped) return;
    stop();
    // A renderer can disappear during navigation or when its frame closes.
    void chrome.tabs
      .sendMessage(
        item.tab,
        { cmd: "orla-video-ready", id: item.id },
        { documentId: item.document },
      )
      .then(
        (r) => {
          if (!r?.ready) return endIf(owner, item.id);
        },
        () => endIf(owner, item.id),
      )
      .catch(ignore);
  });
  source.onMessage.addListener((m) => {
    if (stopped) return;
    if (m?.kind === "ready") ready = true;
    if (m?.kind === "frame") waiting = false;
    if (!["ready", "frame", "failed", "denied", "notice"].includes(m?.kind))
      return;
    try {
      view.postMessage(m);
    } catch {
      stop();
    }
  });
  view.onMessage.addListener((m) => {
    if (!ready || stopped) return;
    if (
      ![
        "next",
        "seek",
        "toggle",
        "mute",
        "rate",
        "volume",
        "download",
      ].includes(m?.op)
    )
      return;
    if (m.op === "next") {
      if (waiting) return;
      waiting = true;
    }
    try {
      source.postMessage(m);
    } catch {
      stop();
    }
  });
}

export function trackPlayer(
  notify: (owner: number) => void,
  reveal: (owner: number, split: boolean) => Promise<void>,
) {
  refresh = notify;
  // A one-use reload ticket lives only in this worker. It cannot cross
  // tabs, source documents, accounts or videos and is never written to disk.
  const reloading = new Map<
    number,
    { id: string; doc: string; expires: number }
  >();
  trackVideoDownloads();
  trackVideoQueue();
  chrome.runtime.onConnect.addListener((port) => {
    if (!port.name.startsWith(receiverName)) return;
    let closed = false;
    port.onDisconnect.addListener(() => {
      closed = true;
      void chrome.runtime.lastError;
    });
    void connect(port, () => closed).catch(() => {
      if (!closed) port.disconnect();
    });
  });
  chrome.runtime.onMessage.addListener((m, s, answer) => {
    if (
      s.id !== chrome.runtime.id ||
      (s.tab && !belongsHere(s.tab)) ||
      !s.tab?.id
    )
      return;
    const owner = s.tab.windowId;
    let work: Promise<unknown>;
    if (m?.cmd === "orla-video-start" && typeof m.id === "string")
      work = start(s, m.id, reveal, m.stay === true);
    else if (
      (m?.cmd === "orla-video-observe" ||
        m?.cmd === "orla-video-mux" ||
        m?.cmd === "orla-video-retry") &&
      validSender(s) &&
      s.frameId === 0 &&
      youtubePage(new URL(s.url!)) &&
      s.origin === new URL(s.url!).origin
    ) {
      const tab = s.tab.id;
      const documentId = s.documentId!;
      if (m.cmd === "orla-video-retry") {
        work = (async () => {
          const source = await chrome.tabs.get(tab);
          const id = source.url && youtubeItem(new URL(source.url));
          if (
            !source.active ||
            source.pendingUrl ||
            !id ||
            m.id !== id ||
            new URL(source.url!).origin !== s.origin
          )
            throw Error(gone);
          const ticket = { id, doc: documentId, expires: Date.now() + 25000 };
          reloading.set(tab, ticket);
          const discard = () => {
            if (reloading.get(tab) === ticket) reloading.delete(tab);
          };
          setTimeout(discard, 25000);
          try {
            await chrome.tabs.reload(tab);
          } catch (e) {
            discard();
            throw e;
          }
        })();
      } else {
        const observe = m.cmd === "orla-video-observe";
        const scheduled = observe && reloading.get(tab);
        if (observe) reloading.delete(tab);
        work = chrome.scripting
          .executeScript({
            target: { tabId: tab, documentIds: [documentId] },
            files: [observe ? "video-feed.js" : "video-mux.js"],
            world: observe ? "MAIN" : "ISOLATED",
            injectImmediately: true,
          })
          .then(() => {
            if (
              scheduled &&
              scheduled.doc !== documentId &&
              scheduled.expires > Date.now() &&
              scheduled.id === youtubeItem(new URL(s.url!)) &&
              s.tab?.active
            )
              return scheduled.id;
          });
      }
    } else if (
      [
        "orla-video-download",
        "orla-video-options",
        "orla-video-background",
        "orla-playlist-mux",
      ].includes(m?.cmd) &&
      validSender(s)
    )
      work = (async () => {
        const tabs = await chrome.tabs.query({ windowId: owner });
        const tab = tabs.find((t) => t.id === s.tab?.id);
        if (
          !tab ||
          !belongsHere(tab) ||
          tab.pendingUrl ||
          s.origin !== new URL(s.url!).origin
        )
          throw Error(gone);
        if (!visible(tab, tabs)) {
          const active = await ticket(owner);
          if (active?.tab !== tab.id || active?.document !== s.documentId)
            throw Error(gone);
        }
        if (m.cmd === "orla-playlist-mux") {
          await chrome.scripting.executeScript({
            target: { tabId: tab.id!, documentIds: [s.documentId!] },
            files: ["video-mux.js"],
            world: "ISOLATED",
            injectImmediately: true,
          });
          return;
        }
        if (m.cmd !== "orla-video-download") return requestStream(s, m);
        await downloadFile(m.url, m.title, m.type);
      })();
    else if (m?.cmd === "orla-player")
      work = act(s, m.id, m.action).then(async () => {
        if (m.action?.kind === "split") await reveal(owner, true);
      });
    else if (m?.cmd === "orla-video-split" && validSender(s) && s.tab.active)
      work = reveal(owner, true);
    else if (m?.cmd === "orla-video-end" && validSender(s)) {
      const id = s.tab.id;
      work = session.get(marker(id)).then((records) =>
        lock((records[marker(id)] as number | undefined) ?? owner, async () => {
          const owner =
            (records[marker(id)] as number | undefined) ?? s.tab!.windowId;
          const item = await ticket(owner);
          if (
            item &&
            item.tab === s.tab!.id &&
            item.document === s.documentId &&
            item.id === m.id
          )
            await unbind(owner, item, false);
        }),
      );
    } else return;
    work.then(
      (result) =>
        answer(
          m.cmd === "orla-video-observe"
            ? { ok: true, retry: result }
            : (m.cmd === "orla-video-options" ||
                  m.cmd === "orla-video-background") &&
                typeof result === "object" &&
                result
              ? { ok: true, ...result }
              : { ok: true },
        ),
      (error) =>
        answer({
          ok: false,
          error:
            error instanceof Error &&
            error.message.length < 240 &&
            !error.message.includes("://")
              ? error.message
              : videoOfflineError,
        }),
    );
    return true;
  });
  async function orphan(
    tab: number,
    frame?: number,
    documentId?: string,
    detached = false,
  ) {
    const owner = (await session.get(marker(tab)))[marker(tab)] as
      number | undefined;
    if (owner === undefined) return;
    await lock(owner, async () => {
      const item = await ticket(owner);
      if (!item || item.tab !== tab) return;
      if (
        detached &&
        item.seat &&
        (await chrome.tabs.get(tab).catch(() => undefined))?.windowId ===
          item.seat.window
      )
        return;
      if (
        frame !== undefined &&
        (item.document === documentId || (frame !== 0 && frame !== item.frame))
      )
        return;
      await unbind(owner, item, false);
    });
  }
  chrome.webNavigation.onCommitted.addListener((d) => {
    if (
      d.frameId === 0 &&
      reloading.has(d.tabId) &&
      (d.transitionType !== "reload" ||
        youtubeItem(new URL(d.url)) !== reloading.get(d.tabId)?.id)
    )
      reloading.delete(d.tabId);
    void orphan(d.tabId, d.frameId, d.documentId).catch(ignore);
  });
  chrome.tabs.onRemoved.addListener((id) => {
    reloading.delete(id);
    void orphan(id).catch(ignore);
  });
  chrome.tabs.onDetached.addListener((id) => {
    void orphan(id, undefined, undefined, true).catch(ignore);
  });
  chrome.tabs.onReplaced.addListener((_, id) => {
    void orphan(id).catch(ignore);
  });
  chrome.windows.onRemoved.addListener((owner) => {
    void lock(owner, async () => {
      const live = await ticket(owner);
      if (live) await unbind(owner, live, true, true);
    }).catch(ignore);
  });
  chrome.tabs.onUpdated.addListener((id, change, tab) => {
    if (!change.title || !belongsHere(tab)) return;
    void session
      .get(marker(id))
      .then((records) => {
        const owner = records[marker(id)];
        if (typeof owner === "number" && owner !== tab.windowId) refresh(owner);
      })
      .catch(ignore);
  });
  // If the user selects a minimized movie in the Windows taskbar, bring
  // the same document back to its owner instead of exposing a second UI.
  chrome.windows.onFocusChanged.addListener((win) => {
    if (win < 0) return;
    void session
      .get(seatKey(win))
      .then((records) => {
        const owner = records[seatKey(win)];
        if (typeof owner !== "number") return;
        return lock(owner, async () => {
          const live = await ticket(owner);
          if (!live?.seat || live.seat.window !== win) return;
          const aux = await chrome.windows.get(win, { populate: true });
          if (
            !aux.focused ||
            aux.state === "minimized" ||
            aux.tabs?.length !== 1
          )
            return;
          await unbind(owner, live, false);
          if ((await chrome.tabs.get(live.tab)).windowId === owner) {
            await chrome.tabs.update(live.tab, { active: true });
            await chrome.windows.update(owner, { focused: true });
          }
        });
      })
      .catch(ignore);
  });
}
