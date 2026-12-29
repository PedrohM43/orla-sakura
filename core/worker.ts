import { trackSplits } from "./split";
import { trackPanes, openTool } from "./panes";
import { underPressure } from "./processes";
import { openMusePanel, trackPanel } from "./side-panel";
import {
  change,
  canSleep,
  changesPolicy,
  settings,
  overBudget,
  type Settings,
} from "./settings";
import { refreshRules, timer } from "./permissions";
import { trackInstagramLogin } from "./instagram-login";
import { applyPolicy } from "../shields/policy";
const log = (err: unknown) => console.warn("Orla", String(err));
const internal = "chrome-extension://" + chrome.runtime.id + "/";
const matches = ["http://*/*", "https://*/*"];
const local = chrome.storage.local;
trackInstagramLogin();
trackPanel();
trackPanes();
trackSplits();
async function configure(p: Settings) {
  await local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  await applyPolicy(p);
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
  const excludeMatches = p.trusted.flatMap((h) => [
    "*://" + h + "/*",
    "*://*." + h + "/*",
  ]);
  if (p.mode !== "standard")
    scripts.push({
      id: "cosmetic",
      css: ["rules/cosmetic.css"],
      matches,
      excludeMatches,
      allFrames: true,
      runAt: "document_start",
      persistAcrossSessions: true,
    });
  const registered = await chrome.scripting.getRegisteredContentScripts();
  const all = registered.map((x) => x.id);
  const css = scripts.find((x) => x.id === "cosmetic");
  if (css && all.includes("cosmetic"))
    await chrome.scripting.updateContentScripts([css]);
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
      await local.set({ policyError: String(e) });
    });
  return applying;
}
async function startup() {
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
  if (!tab.id || tab.incognito || tab.pinned || booting.has(tab.id)) return;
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
      !current.incognito
    ) {
      // Retain this signal through the redirect. A worker installed during
      // a package upgrade can miss onStartup and onInstalled("install").
      if (sole) packagedStart = true;
      await chrome.tabs.update(id, {
        url: chrome.runtime.getURL("index.html"),
      });
    }
  } finally {
    booting.delete(id);
  }
}
let adopting: Promise<void> | undefined;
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
  const blank = (s?: string) =>
    !!s &&
    /^chrome:\/\/(newtab|new-tab-page|new-tab-page-third-party)\/?$/.test(s);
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
      t.incognito ||
      t.pinned ||
      !blank(t.pendingUrl || t.url)
    )
      return;
    if (t.status !== "complete" && ms < 1500) continue;
    const loaded = await chrome.runtime
      .getContexts({
        tabIds: [t.id],
        documentUrls: [internal + "index.html"],
      })
      .catch(() => []);
    if (loaded.length) return;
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
    tab.incognito ||
    !/^chrome:\/\/(new-tab-page-third-party|new-tab-page|newtab)\/?$/.test(
      tab.url || "",
    )
  )
    return;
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
    const session = chrome.storage.session;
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
void chrome.storage.session
  .get("homeBoot")
  .then(async ({ homeBoot }) => {
    const v = chrome.runtime.getManifest().version;
    if (homeBoot === v) return;
    await chrome.storage.session.set({ homeBoot: v });
    await requestHome();
    // When an unpacked worker is replaced, Chromium can miss both events.
    // Reapply the privacy policy without running end-of-session data removal
    // during a live extension update.
    if (!starting && !(await chrome.storage.session.get("started")).started) {
      await beginSession(packagedStart).catch(cleanupFailed);
      await startup();
    }
  })
  .catch(log);
chrome.windows.onCreated.addListener(() => {
  void navigator.locks
    .request("orla-prefs", async () => {
      if ((await chrome.storage.session.get("started")).started)
        await local.set({ clearPending: (await settings()).clear });
    })
    .catch(log);
});
chrome.permissions.onRemoved.addListener(({ permissions }) => {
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
    void chrome.storage.session.set({ [key]: Boolean(m.changed || m.playing) });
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
    clearData(m.data)
      .then(() => reply(true))
      .catch(() => reply(false));
    return true;
  }
});
const clearTab = async (id: number) => {
  const keys = await chrome.storage.session.getKeys();
  await chrome.storage.session.remove(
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
  const p = await settings(),
    now = Date.now();
  if (!p.sleep) return 0;
  const all = await chrome.tabs.query({});
  const live = all.filter((t) => !t.discarded);
  const candidates = live.filter((t) => canSleep(t, p, now, true));
  const pressure = candidates.length
    ? await underPressure(candidates, p)
    : new Set<number>();
  let count = 0;
  for (const tab of live.sort(
    (a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0),
  )) {
    const aboveTarget =
      (p.maxTabs > 0 && live.length - count > p.maxTabs) ||
      pressure.has(tab.id || 0);
    if (!tab.id || !canSleep(tab, p, now, aboveTarget || p.heapLimit > 0))
      continue;
    try {
      const state = await chrome.storage.session.get(null);
      if (
        state["player-owner:" + tab.id] !== undefined ||
        Object.entries(state).some(
          ([k, v]) => k.startsWith("busy:" + tab.id + ":") && v,
        )
      )
        continue;
      const info = await chrome.tabs.sendMessage(
        tab.id,
        { cmd: "metrics" },
        { frameId: 0 },
      );
      if (!info || info.changed || info.playing) continue;
      const early = aboveTarget || overBudget(info.heap, p.heapLimit);
      if (!canSleep(tab, p, now, early)) continue;
      const fresh = await chrome.tabs.get(tab.id);
      if (fresh.url !== tab.url || !canSleep(fresh, p, Date.now(), early))
        continue;
      if ((await chrome.tabs.discard(tab.id))?.discarded) count++;
    } catch {
      /* Closed, changed, protected or unavailable. */
    }
  }
  return count;
}
chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === "orla-sleep") void suspend();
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
    if (id !== undefined && id >= 0 && !activeTab?.incognito) {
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
// Aggregate locally. Never retain a URL or a tab ID.
let n = 0,
  scheduled = false;
chrome.declarativeNetRequest.onRuleMatchedDebug?.addListener(({ rule }) => {
  if (
    !["ads", "privacy", "threat", "base", "strict", "aggressive"].includes(
      rule.rulesetId,
    )
  )
    return;
  if (
    (rule.rulesetId === "base" && rule.ruleId < 4) ||
    (rule.rulesetId === "strict" && rule.ruleId === 3)
  )
    return;
  n++;
  if (!scheduled) {
    scheduled = true;
    setTimeout(async () => {
      const { hits = 0 } = await local.get("hits");
      const delta = n;
      n = 0;
      scheduled = false;
      await local.set({ hits: Number(hits) + delta });
    }, 600);
  }
});
