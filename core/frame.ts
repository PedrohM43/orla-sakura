import { sessionStore } from "./session";
import { belongsHere } from "./context";
// surface.html contains Orla's own tools. It is the only resource that a
// website can request. Loading it by URL alone must never render any data.
type Sender = chrome.runtime.MessageSender;
const origin = chrome.runtime.getURL("");
type Ticket = {
  parent: string;
  tabId: number;
  owner: number;
  expires: number;
  music: boolean;
};
const tickets = new Map<string, Ticket>();
const frameKey = (tabId: number) => "surface:" + tabId;
const musicKey = (tabId: number) => "music-surface:" + tabId;
const store = sessionStore();
export function topSite(sender: Sender) {
  return (
    sender.id === chrome.runtime.id &&
    sender.frameId === 0 &&
    !!sender.tab?.id &&
    belongsHere(sender.tab) &&
    !!sender.documentId &&
    /^https?:\/\//.test(sender.url || "")
  );
}
export function surface(sender: Sender) {
  return (
    sender.url?.split("#")[0] === origin + "surface.html" &&
    !!sender.tab?.id &&
    (sender.frameId ?? 0) > 0
  );
}
export async function trustedUI(sender: Sender): Promise<boolean> {
  if (
    sender.id !== chrome.runtime.id ||
    (sender.tab && !belongsHere(sender.tab)) ||
    !sender.url?.startsWith(origin)
  )
    return false;
  if (surface(sender)) {
    const key = frameKey(sender.tab!.id!);
    const other = musicKey(sender.tab!.id!);
    const docs = await store.get([key, other]);
    return (
      !!sender.documentId &&
      (docs[key] === sender.documentId || docs[other] === sender.documentId)
    );
  }
  return ["index.html", "panel.html", "rail.html"].includes(
    sender.url.slice(origin.length).split(/[?#]/)[0],
  );
}

async function verify(token: unknown, sender: Sender) {
  if (
    typeof token !== "string" ||
    !surface(sender) ||
    !sender.documentId ||
    (sender.tab && !belongsHere(sender.tab))
  )
    return false;
  const ticket = tickets.get(token);
  tickets.delete(token);
  if (
    !ticket ||
    ticket.expires < Date.now() ||
    sender.tab?.id !== ticket.tabId ||
    sender.tab.windowId !== ticket.owner ||
    !sender.frameId
  )
    return false;
  const top = await chrome.webNavigation.getFrame({
    tabId: ticket.tabId,
    frameId: 0,
  });
  if (top?.documentId !== ticket.parent) return false;
  const info = await chrome.webNavigation
    .getFrame({ tabId: ticket.tabId, frameId: sender.frameId })
    .catch(() => null);
  // Some builds omit extension subframes. The one-use capability is still
  // bound to the document, window and tab that requested the surface.
  if (
    info &&
    (info.parentFrameId !== 0 ||
      (info.parentDocumentId && info.parentDocumentId !== ticket.parent) ||
      info.documentId !== sender.documentId)
  )
    return false;
  await store.set({
    [(ticket.music ? musicKey : frameKey)(ticket.tabId)]: sender.documentId,
  });
  return ticket.music ? "music" : "drawer";
}

export function trackFrames() {
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (msg?.cmd === "orla-frame" && topSite(sender)) {
      const now = Date.now();
      for (const [key, value] of tickets)
        if (value.expires <= now) tickets.delete(key);
      const token = crypto.randomUUID();
      tickets.set(token, {
        music: msg.music === true,
        parent: sender.documentId!,
        tabId: sender.tab!.id!,
        owner: sender.tab!.windowId,
        expires: now + 15000,
      });
      reply({ token });
      return;
    }
    if (msg?.cmd === "orla-verify-frame") {
      verify(msg.token, sender)
        .then((kind) => reply({ ok: !!kind, music: kind === "music" }))
        .catch(() => reply({ ok: false }));
      return true;
    }
    if (msg?.cmd === "orla-frame-rendered" && surface(sender)) {
      void trustedUI(sender)
        .then(async (ok) => {
          if (ok)
            await chrome.tabs.sendMessage(
              sender.tab!.id!,
              { cmd: "orla-surface-ready", app: msg.app },
              { frameId: 0 },
            );
        })
        .catch(() => {});
    }
  });
  chrome.tabs.onRemoved.addListener((id) => {
    void store.remove([frameKey(id), musicKey(id)]);
  });
}
