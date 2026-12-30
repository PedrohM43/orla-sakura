import identity from "../extensions/ublock/identity.json";
import { isPrivate, belongsHere } from "../core/context";
import type { Settings } from "../core/settings";
import { trustedUI } from "../core/frame";

// The pinned, separate component uses an Orla-specific public identity.
// The command surface is fixed. No page URL, script or file path is sent.
const protocol = "orla-shield-v1";
export type OriginStats = {
  version: string;
  ready: boolean;
  enabled: boolean;
  incognito: boolean;
  incognitoAllowed: boolean;
  trusted: boolean;
  page: number;
  total: number;
  lists: number;
};
const policy = (p: Settings) => ({ on: p.adBlock, trusted: p.trusted });
const actions = [
  "status",
  "dashboard",
  "lists",
  "filters",
  "log",
  "trusted",
] as const;
type Action = (typeof actions)[number];
async function send(command: Action | "sync", tabId?: number, p?: Settings) {
  const reply = await chrome.runtime
    .sendMessage(identity.id, {
      command,
      protocol,
      incognito: isPrivate,
      tabId,
      policy: p ? policy(p) : undefined,
    })
    .catch(() => null);
  if (command !== "status" && command !== "sync") return reply?.ok === true;
  if (
    !reply ||
    reply.version !== identity.version ||
    reply.incognito !== isPrivate ||
    !["page", "total", "lists"].every(
      (k) => Number.isSafeInteger(reply[k]) && reply[k] >= 0,
    ) ||
    !["enabled", "ready", "trusted", "incognitoAllowed"].every(
      (k) => typeof reply[k] === "boolean",
    )
  )
    return;
  return reply as OriginStats;
}

let running = false;
export const usingOrigin = () => running;
export async function syncOrigin(p: Settings) {
  const status = await send("sync", undefined, p);
  running =
    !!status &&
    typeof status === "object" &&
    status.ready &&
    status.enabled === p.adBlock;
  // Chromium shares the enabled DNR rulesets across the two workers.
  // Keep fallback network rules when only Orla has private access.
  return (
    running &&
    typeof status === "object" &&
    (isPrivate ||
      status.incognitoAllowed ||
      !(await new Promise<boolean>((done) =>
        chrome.extension.isAllowedIncognitoAccess(done),
      )))
  );
}

export function trackOrigin(reconfigure: () => Promise<void>) {
  chrome.runtime.onMessageExternal.addListener((msg, s, reply) => {
    if (
      s.id !== identity.id ||
      s.tab ||
      s.url !== "chrome-extension://" + identity.id + "/background.html" ||
      msg?.protocol !== protocol ||
      msg?.incognito !== isPrivate ||
      msg?.command !== "online"
    )
      return;
    void reconfigure().then(
      () => reply({ ok: running }),
      () => reply({ ok: false }),
    );
    return true;
  });
  for (const event of [
    chrome.management.onDisabled,
    chrome.management.onEnabled,
    chrome.management.onInstalled,
  ])
    event.addListener((info) => {
      if (info.id === identity.id) void reconfigure();
    });
  chrome.management.onUninstalled.addListener((id) => {
    if (id === identity.id) void reconfigure();
  });
  chrome.runtime.onMessage.addListener((msg, s, reply) => {
    if (msg?.cmd !== "orla-ublock" || !actions.includes(msg.action)) return;
    void (async () => {
      if (!(await trustedUI(s))) return;
      if (msg.tabId !== undefined) {
        if (!Number.isSafeInteger(msg.tabId) || msg.tabId < 1) return;
        const tab = await chrome.tabs.get(msg.tabId);
        if (
          !tab.active ||
          !belongsHere(tab) ||
          (s.tab && s.tab.windowId !== tab.windowId)
        )
          return;
      }
      const result = await send(msg.action, msg.tabId);
      if (
        msg.action === "status" &&
        (typeof result === "object" && result?.ready) !== running
      )
        void reconfigure();
      return result;
    })().then(
      (v) => reply(v ?? null),
      () => reply(null),
    );
    return true;
  });
}
