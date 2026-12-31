import { sessionStore } from "./session";
import { belongsHere, isPrivate } from "./context";
import { trackSplits } from "./split";
import { trackStore } from "./web-store";
import { trackPanes, openTool, refreshAmbience } from "./panes";
import { releaseIdle } from "./resource-control";
import { openMusePanel, trackPanel } from "./side-panel";
import {
  change,
  changesPolicy,
  matches as matchesHost,
  settings,
  type Settings,
} from "./settings";
import { refreshRules, timer } from "./permissions";
import { trackInstagramLogin } from "./instagram-login";
import { applyPolicy } from "../shields/policy";
import { trackShield } from "../shields/engine";
import { syncOrigin, trackOrigin } from "../shields/ublock";
import { youtubeHosts } from "./video-site";
const log = (err: unknown) => console.warn("Orla", String(err));
declare const __ORLA_SPACES_PREVIEW__: boolean;
const internal = "chrome-extension://" + chrome.runtime.id + "/";
const matches = ["http://*/*", "https://*/*"];
const local = chrome.storage.local;
trackInstagramLogin();
trackPanel();
trackPanes();
trackStore();
trackSplits();
trackShield(init);
trackOrigin(init);
// Install session-only permissions before the first private page settles.
if (isPrivate) void refreshRules().catch(log);
async function configure(p: Settings) {
  const full = await syncOrigin(p);
  // Chromium shares dynamic rules, script registrations and profile
  // settings across the two workers. Only the ordinary worker owns them.
  if (isPrivate) return;
  await local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  await applyPolicy(p, full);
  const scripts: chrome.scripting.RegisteredContentScript[] = [];
  for (const [id, enabled, world] of [
    ["fingerprint", p.fingerprint, "MAIN"],
    ["strict", p.fingerprint && p.mode !== "standard", "MAIN"],
    ["gestures", p.gestures, "ISOLATED"],
  ] as const) {
    if (enabled)
      scripts.push({
        id,
        world,
        js: [id + ".js"],
        matches,
        allFrames: true,
        runAt: "document_start",
        persistAcrossSessions: true,
      });
  }
  // Each origin has an independent registration so an exception for the
  // mobile site never changes the desktop site (or vice versa).
  if (p.adBlock && p.youtubeAds) {
    for (const host of youtubeHosts) {
      if (matchesHost(host, p.trusted)) continue;
      scripts.push({
        id: "player-" + host,
        world: "MAIN",
        js: ["youtube-player.js"],
        matches: ["https://" + host + "/*"],
        allFrames: false,
        runAt: "document_start",
        persistAcrossSessions: true,
      });
    }
  }
  const registered = await chrome.scripting.getRegisteredContentScripts();
  const all = registered.map((x) => x.id);
  const remove = all.filter((id) => !scripts.some((s) => s.id === id));
  if (remove.length)
    await chrome.scripting.unregisterContentScripts({ ids: remove });
  const add = scripts.filter((s) => !all.includes(s.id));
  if (add.length) await chrome.scripting.registerContentScripts(add);
  const { network, services, websites } = chrome.privacy;
  const controls = [
    [network.networkPredictionEnabled, p.preload, "pré-carregamento"],
    [services.searchSuggestEnabled, false, "sugestões de busca"],
    [services.alternateErrorPagesEnabled, false, "páginas de erro"],
    [services.spellingServiceEnabled, false, "corretor remoto"],
    [websites.hyperlinkAuditingEnabled, false, "auditoria de links"],
    [websites.thirdPartyCookiesAllowed, false, "cookies de terceiros"],
    [websites.doNotTrackEnabled, true, "Do Not Track"],
    [network.webRTCIPHandlingPolicy, "disable_non_proxied_udp", "WebRTC"],
  ] as const;
  const failed = (
    await Promise.all(
      controls.map(async ([setting, value, label]) => {
        if (!setting) return;
        try {
          const option = setting as chrome.types.ChromeSetting<any>;
          await option.set({ value });
          if ((await option.get({})).value !== value) return label;
        } catch (e) {
          log(e);
          return label;
        }
      }),
    )
  ).filter(Boolean);
  await local.set({
    policyError: failed.length
      ? "Verifique a política do navegador para " + failed.join(", ") + "."
      : "",
  });
}
let applying = Promise.resolve();
function init() {
  applying = applying
    .then(async () => configure(await settings()))
    .catch(async (e) => {
      log(e);
      if (!isPrivate) await local.set({ policyError: String(e) });
    });
  return applying;
}
async function startup() {
  if (isPrivate) {
    await init();
    await sessionStore().set({ started: true });
    return;
  }
  // The first Chromium navigation can precede loading unpacked new-tab overrides.
  // Adopt only a single native empty tab. Never replace a pending user URL.
  await init();
  await chrome.sidePanel
    .setPanelBehavior({ openPanelOnActionClick: true })
    .catch(log);
  const alarm = await chrome.alarms.get("orla-sleep");
  if (alarm?.periodInMinutes !== 1)
    await chrome.alarms.create("orla-sleep", { periodInMinutes: 1 });
  await refreshRules().catch(log);
}

// The launcher opens this plain document from the local package. It
// contains no profile information or routing parameters. Only replace
// the same document if the user has not already navigated away.
const booting = new Set<number>();
let packagedStart = false;
function landing(raw?: string) {
  if (!raw || !raw.startsWith("file:///")) return false;
  try {
    const u = new URL(raw);
    return (
      !u.host &&
      !u.search &&
      !u.hash &&
      u.pathname.endsWith("/extension/inicio-orla.html")
    );
  } catch {
    return false;
  }
}
async function finishBoot(tab: chrome.tabs.Tab) {
  if (!tab.id || !belongsHere(tab) || tab.pinned || booting.has(tab.id)) return;
  const id = tab.id;
  booting.add(id);
  try {
    const sole =
      tab.index === 0 &&
      tab.active &&
      !tab.openerTabId &&
      (await chrome.tabs.query({ windowType: "normal" })).length === 1;
    const current = await chrome.tabs.get(id);
    if (
      !current.pendingUrl &&
      current.windowId === tab.windowId &&
      landing(current.url) &&
      current.url === tab.url &&
      !current.pinned &&
      belongsHere(current)
    ) {
      // Retain this signal through the redirect. A worker installed during
      // a package upgrade can miss onStartup and onInstalled("install").
      if (sole) packagedStart = true;
      await chrome.tabs.update(id, {
        url: chrome.runtime.getURL(
          __ORLA_SPACES_PREVIEW__ ? "index.html#espacos" : "index.html",
        ),
      });
    }
  } finally {
    booting.delete(id);
  }
}
let adopting: Promise<void> | undefined;
const nativeBlank = (url?: string) =>
  /^chrome:\/\/(newtab|new-tab-page|new-tab-page-third-party|new-tab-page-incognito)\/?$/.test(
    url || "",
  );
// A split worker may start after the first private navigation has already
// finished. Recheck only native blank tabs in the window that signalled us.
// Never replace a typed URL, a restored document or a different extension.
const adoptingPrivate = new Set<number>();
async function privateHome(windowId?: number) {
  if (!isPrivate || windowId === -1) return;
  const list = await chrome.tabs.query({
    windowType: "normal",
    ...(windowId === undefined ? {} : { windowId }),
  });
  await Promise.allSettled(
    list.map(async (tab) => {
      const id = tab.id;
      if (
        !id ||
        !tab.incognito ||
        tab.pinned ||
        tab.pendingUrl ||
        !nativeBlank(tab.url) ||
        adoptingPrivate.has(id)
      )
        return;
      adoptingPrivate.add(id);
      try {
        const contexts = await chrome.runtime.getContexts({ tabIds: [id] });
        if (
          contexts.some((c) =>
            c.documentUrl?.startsWith(internal + "index.html"),
          )
        )
          return;
        const latest = await chrome.tabs.get(id);
        if (
          latest.incognito &&
          latest.windowId === tab.windowId &&
          !latest.pinned &&
          !latest.pendingUrl &&
          latest.url === tab.url
        )
          await chrome.tabs.update(id, { url: internal + "index.html" });
      } finally {
        adoptingPrivate.delete(id);
      }
    }),
  );
}
if (isPrivate) {
  void privateHome().catch(log);
  chrome.windows.onCreated.addListener((win) => {
    if (!win.incognito || win.type !== "normal") return;
    for (const delay of [120, 650, 1800])
      setTimeout(() => void privateHome(win.id).catch(() => {}), delay);
  });
  chrome.tabs.onCreated.addListener((tab) => {
    if (tab.incognito && nativeBlank(tab.pendingUrl || tab.url))
      setTimeout(() => void privateHome(tab.windowId).catch(() => {}), 400);
  });
}
function requestHome() {
  if (!adopting)
    adopting = adoptHome()
      .catch(log)
      .finally(() => {
        adopting = undefined;
      });
  return adopting;
}
// Register this before awaiting policy initialization. Chromium may open an
// empty local tab before installing the unpacked extension on an upgrade.
async function adoptHome() {
  if (isPrivate) return privateHome();
  const blank = nativeBlank;
  for (const ms of [75, 325, 900, 1500, 2500, 3000, 4500]) {
    await new Promise((resolve) => setTimeout(resolve, ms));
    const tabs = await chrome.tabs.query({ windowType: "normal" });
    if (!tabs.length) continue;
    const packaged = tabs.filter((t) => landing(t.url));
    if (packaged.length) {
      await Promise.allSettled(packaged.map(finishBoot));
      return;
    }
    const [t] = tabs;
    if (!t.pendingUrl && (!t.url || t.url === "about:blank")) continue;
    if (
      tabs.length !== 1 ||
      !t.id ||
      !belongsHere(t) ||
      t.pinned ||
      !blank(t.pendingUrl || t.url)
    )
      return;
    if (t.status !== "complete" && ms < 1500) continue;
    // An extension override may still have the virtual chrome://newtab URL
    // while the user is already in #extensions or the theme editor.
    const loaded = await chrome.runtime
      .getContexts({ tabIds: [t.id] })
      .catch(() => []);
    if (
      loaded.some(
        (ctx) => ctx.documentUrl?.split(/[?#]/)[0] === internal + "index.html",
      )
    )
      return;
    const latest = await chrome.tabs.get(t.id);
    if (!blank(latest.pendingUrl || latest.url)) return;
    await chrome.tabs.update(t.id, { url: internal + "index.html" });
    return;
  }
}
chrome.tabs.onUpdated.addListener((id, change, tab) => {
  if (
    landing(tab.url) &&
    (change.status === "complete" || change.title?.endsWith(" · Orla"))
  ) {
    void finishBoot(tab).catch(log);
    return;
  }
  if (
    change.status !== "complete" ||
    tab.pinned ||
    !belongsHere(tab) ||
    !nativeBlank(tab.url)
  )
    return;
  if (isPrivate) {
    void privateHome(tab.windowId).catch(log);
    return;
  }
  void (async () => {
    if ((await chrome.runtime.getContexts({ tabIds: [id] })).length) return;
    const current = await chrome.tabs.get(id);
    if (current.url !== tab.url || current.pendingUrl) return;
    await chrome.tabs.update(id, { url: internal + "index.html" });
  })().catch(log);
});
async function cleanupFailed(error: unknown) {
  log(error);
  await local.set({
    cleanupError: "A limpeza automática falhou. Confira os dados de navegação.",
  });
}
// With --load-extension Chromium emits "install" on a fresh process, even
// when the profile is reused. A forced shutdown can skip onRemoved entirely.
async function beginSession(confirmedStart = true) {
  await navigator.locks.request("orla-prefs", async () => {
    const session = sessionStore();
    const { started, profileStarted } = await session.get([
      "started",
      "profileStarted",
    ]);
    if (profileStarted || (started && !confirmedStart)) return;
    // session storage is also reset by a live extension update. Mere absence
    // of "started" must not trigger browser-data deletion in a running profile.
    // A late onStartup event may still handle a pending cleanup exactly once.
    if (!confirmedStart) {
      await session.set({ started: true });
      return;
    }
    const { clearPending } = await local.get("clearPending");
    const { clear } = await settings();
    const prior = clearPending as Partial<Settings["clear"]> | undefined;
    try {
      if (prior)
        await clearData({
          history: !!prior.history && clear.history,
          cookies: !!prior.cookies && clear.cookies,
          site: !!prior.site && clear.site,
          cache: !!prior.cache && clear.cache,
        });
      await local.remove("cleanupError");
    } catch (error) {
      await cleanupFailed(error);
    }
    await local.set({ clearPending: clear });
    await session.set({ started: true, profileStarted: true });
  });
}
let starting: Promise<void> | undefined;
function startProfile() {
  // Unpacked builds can receive both installation and startup events.
  // Coalesce overlapping requests, without suppressing later preference edits.
  void requestHome();
  if (isPrivate) {
    void startup().catch(log);
    return;
  }
  if (!starting)
    starting = beginSession()
      .catch(cleanupFailed)
      .finally(() => startup().catch(log))
      .finally(() => {
        starting = undefined;
      });
}
chrome.runtime.onStartup.addListener(startProfile);
chrome.runtime.onInstalled.addListener(({ reason }) => {
  void requestHome();
  if (reason === "install") startProfile();
  else void startup().catch(log);
});
// An unpacked upgrade can evaluate the new worker after both startup
// events. The adopted document must still be the one empty normal tab.
void sessionStore()
  .get("homeBoot")
  .then(async ({ homeBoot }) => {
    const v = chrome.runtime.getManifest().version;
    if (homeBoot === v) {
      await settings().then(syncOrigin);
      return;
    }
    await sessionStore().set({ homeBoot: v });
    await requestHome();
    // When an unpacked worker is replaced, Chromium can miss both events.
    // Reapply the privacy policy without running end-of-session data removal
    // during a live extension update.
    if (!starting && !(await sessionStore().get("started")).started) {
      if (!isPrivate) await beginSession(packagedStart).catch(cleanupFailed);
      await startup();
    }
  })
  .catch(log);
chrome.windows.onCreated.addListener(() => {
  if (isPrivate) return;
  void navigator.locks
    .request("orla-prefs", async () => {
      if ((await sessionStore().get("started")).started)
        await local.set({ clearPending: (await settings()).clear });
    })
    .catch(log);
});
chrome.permissions.onRemoved.addListener(({ permissions }) => {
  if (isPrivate) return;
  if (permissions?.includes("processes"))
    void change({ monitor: false, processLimit: 0, ramLimit: 0 }).catch(log);
});
chrome.storage.onChanged.addListener((d, area) => {
  if (
    area === "local" &&
    d.prefs &&
    changesPolicy(
      d.prefs.oldValue as Partial<Settings> | undefined,
      d.prefs.newValue as Partial<Settings> | undefined,
    )
  )
    void init();
});
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (
    m.cmd === "gesture" &&
    sender.tab &&
    sender.url?.match(/^https?:/) &&
    ["left", "right", "up", "down"].includes(m.direction)
  ) {
    void settings()
      .then((p) =>
        reply(
          p.gestures
            ? p.motions[m.direction as keyof Settings["motions"]]
            : "off",
        ),
      )
      .catch(() => reply("off"));
    return true;
  }
  if (m.cmd === "activity" && sender.tab?.id) {
    const key = "busy:" + sender.tab.id + ":" + sender.frameId;
    void sessionStore().set({ [key]: Boolean(m.changed || m.playing) });
    return;
  }
  if (!sender.url?.startsWith(internal)) return;
  if (m.cmd === "permission") {
    refreshRules(m.edit)
      .then(() => reply({ ok: true }))
      .catch((e) => reply({ ok: false, error: String(e) }));
    return true;
  }
  if (m.cmd === "sweep") {
    suspend()
      .then(reply)
      .catch(() => reply(0));
    return true;
  }
  if (m.cmd === "clean") {
    if (isPrivate) {
      reply(false);
      return;
    }
    clearData(m.data)
      .then(() => reply(true))
      .catch(() => reply(false));
    return true;
  }
});
const clearTab = async (id: number) => {
  const keys = await sessionStore().getKeys();
  await sessionStore().remove(
    keys.filter((k) => k.startsWith("busy:" + id + ":")),
  );
};
chrome.tabs.onRemoved.addListener((id) => {
  void clearTab(id);
});
chrome.webNavigation.onCommitted.addListener((d) => {
  if (d.frameId === 0) void clearTab(d.tabId);
});
async function suspend() {
  return (await releaseIdle()).length;
}
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "orla-sleep") {
    void suspend();
    void refreshAmbience().catch(log);
  }
  if (a.name === timer) void refreshRules().catch(log);
});
async function clearData(d: Settings["clear"]) {
  if (!d || !Object.values(d).some(Boolean)) return;
  await chrome.browsingData.remove(
    {
      since: 0,
      originTypes: {
        unprotectedWeb: true,
        protectedWeb: false,
        extension: false,
      },
    },
    {
      history: d.history,
      cache: d.cache,
      cookies: d.cookies,
      localStorage: d.site,
      indexedDB: d.site,
      cacheStorage: d.site,
      serviceWorkers: d.site,
      fileSystems: d.site,
    },
  );
}
chrome.windows.onRemoved.addListener(async () => {
  if (isPrivate) return;
  await navigator.locks
    .request("orla-prefs", async () => {
      if ((await chrome.windows.getAll()).length) return;
      await clearData((await settings()).clear);
      if (!(await chrome.windows.getAll()).length)
        await local.remove(["clearPending", "cleanupError"]);
    })
    .catch(cleanupFailed);
});
chrome.commands.onCommand.addListener(async (cmd, activeTab) => {
  if (cmd === "muse") {
    const id = activeTab?.windowId;
    if (id !== undefined && id >= 0 && activeTab && belongsHere(activeTab)) {
      if (
        /^(https?:|chrome:\/\/newtab|chrome-extension:)/.test(
          activeTab?.url || "",
        )
      )
        await openTool(id, "muse").catch(log);
      else await openMusePanel(id).catch(log);
    }
    return;
  }
  if (cmd === "panel") {
    // open() must run in the keyboard gesture, before an async window lookup.
    const id = activeTab?.windowId;
    if (id !== undefined && id >= 0)
      await chrome.sidePanel.open({ windowId: id }).catch(log);
    else
      await chrome.sidePanel
        .open({ windowId: chrome.windows.WINDOW_ID_CURRENT })
        .catch(log);
    return;
  }
  if (cmd === "palette")
    await chrome.tabs.create({ url: internal + "index.html#commands" });
  if (
    [
      "options",
      "controls",
      "vault",
      "privacy",
      "performance",
      "permissions",
      "extensions",
      "clear",
    ].includes(cmd)
  )
    await chrome.tabs.create({ url: internal + "index.html#" + cmd });
  if (cmd === "reader") {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (tab?.id && tab.url?.startsWith("http"))
      await chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: ["reader.js"] })
        .catch(log);
  }
});
