// SPDX-License-Identifier: GPL-3.0-or-later
// Orla modification, 2026-12-29. No messages from pages or content scripts.
// Only the Orla worker can sync the power switch, read aggregate counters
// or request a fixed internal page. uBO owns all advanced controls.
import "./ublock.js";
import engine from "./background.js";
import { filteringBehaviorChanged } from "./broadcast.js";
import { hostnameFromURI } from "./uri-utils.js";

const orla = "__ORLA_ID__";
const incognito = chrome.extension.inIncognitoContext === true;
let enabled = true;
let exceptions = [];
const check = engine.isTrustedSite.bind(engine);
function paused(url) {
  if (!/^https?:\/\//i.test(url)) return false;
  if (!enabled) return true;
  if (exceptions.length === 0) return false;
  const host = hostnameFromURI(url);
  return exceptions.some(
    (domain) => host === domain || host.endsWith("." + domain),
  );
}
engine.isTrustedSite = (url) => paused(url) || check(url);
engine.isNotTrustedSite = (url) => !engine.isTrustedSite(url);

function sync(config) {
  if (
    typeof config?.on !== "boolean" ||
    !Array.isArray(config.trusted) ||
    config.trusted.length > 200 ||
    !config.trusted.every(
      (host) =>
        typeof host === "string" &&
        host.length < 256 &&
        /^[a-z0-9.:[\]-]+$/i.test(host),
    )
  )
    return false;
  if (
    config.on !== enabled ||
    JSON.stringify(config.trusted) !== JSON.stringify(exceptions)
  ) {
    enabled = config.on;
    exceptions = config.trusted.slice();
    for (const store of engine.pageStores.values())
      store.netFilteringCache?.empty();
    filteringBehaviorChanged({});
  }
  return true;
}

const doors = {
  dashboard: "dashboard.html",
  lists: "dashboard.html#3p-filters.html",
  filters: "dashboard.html#1p-filters.html",
  log: "logger-ui.html",
  trusted: "dashboard.html#whitelist.html",
};

async function answer(msg) {
  if (msg.command === "sync" && !sync(msg.policy)) return;
  if (Object.hasOwn(doors, msg.command)) {
    await chrome.tabs.create({
      url: chrome.runtime.getURL(doors[msg.command]),
    });
    return { ok: true };
  }
  if (msg.command !== "status" && msg.command !== "sync") return;
  let page = 0,
    trusted = false;
  if (Number.isInteger(msg.tabId) && msg.tabId > 0) {
    const tab = await chrome.tabs.get(msg.tabId);
    if (
      tab.incognito !== incognito ||
      !tab.active ||
      !/^https?:\/\//.test(tab.url || "")
    )
      return;
    const store = engine.pageStoreFromTabId(tab.id);
    page = store?.counts?.blocked?.any || 0;
    trusted = check(tab.url);
  }
  return {
    version: chrome.runtime.getManifest().version,
    ready: engine.readyToFilter === true,
    enabled,
    incognito,
    trusted,
    page,
    incognitoAllowed: await new Promise((done) =>
      chrome.extension.isAllowedIncognitoAccess(done),
    ),
    lists: engine.selectedFilterLists?.length || 0,
    total: engine.requestStats?.blockedCount || 0,
  };
}
chrome.runtime.onMessageExternal.addListener((msg, sender, reply) => {
  if (
    sender.id !== orla ||
    sender.tab ||
    msg?.protocol !== "orla-shield-v1" ||
    msg.incognito !== incognito ||
    (sender.url && !sender.url.startsWith("chrome-extension://" + orla + "/"))
  )
    return;
  answer(msg).then(reply, () => reply(null));
  return true;
});

async function connect() {
  // The two module graphs can finish in either order. Never announce a
  // ready engine while uBO is still building its filter tables.
  for (let i = 0; i < 160 && !engine.readyToFilter; i++) {
    await new Promise((resolve) => setTimeout(resolve, 125));
  }
  if (!engine.readyToFilter) return;
  for (const ms of [0, 300, 900, 2500, 5000]) {
    if (ms) await new Promise((resolve) => setTimeout(resolve, ms));
    try {
      const reply = await chrome.runtime.sendMessage(orla, {
        protocol: "orla-shield-v1",
        command: "online",
        incognito,
      });
      if (reply?.ok) return;
    } catch {}
  }
}
void connect();
