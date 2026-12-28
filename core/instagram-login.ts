import { settings } from "./settings";
import { topSite } from "./frame";

const instagram = "https://www.instagram.com";
const facebook = "https://www.facebook.com";
const loginPage =
  /^https:\/\/www\.instagram\.com\/(?:accounts\/login\/?)?(?:[?#]|$)/;
const handoff = /^https:\/\/www\.facebook\.com\/oidc\/?(?:[?#]|$)/;
const provider =
  /^https:\/\/www\.facebook\.com\/(?:oidc|login(?:\.php)?|dialog\/oauth|checkpoint|two_step_verification)(?:[/?#]|$)/;
const duration = 5 * 60_000;
const alarm = "orla-instagram-expire";
const pending = "instagramLoginCleanup";
const key = "instagramLogin";
const scope = "regular" as const;
type Lease = { tabId: number; until: number };

// One non-renewable grant, owned by the tab that initiated the sign-in.
// Chromium applies a pair of content settings to the profile, not to a tab.
// Do not keep navigation URLs, login parameters, or cookie data.
export function trackInstagramLogin() {
  const rules = chrome.contentSettings.cookies;
  const { session, local } = chrome.storage;
  let intent: Lease | undefined;
  let lease: Lease | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  function run(operation: () => Promise<void>) {
    queue = queue.then(operation).catch(() => {
      console.warn("Orla: falha ao conferir a exceção de login.");
    });
  }
  async function revoke() {
    lease = undefined;
    clearTimeout(timeout);
    try {
      // Only this feature owns Orla's contentSettings.cookies rules. Clearing
      // them preserves website data and the user's own settings. A failed
      // cleanup must not leave a restorable lease behind for the next alarm.
      try {
        await rules.clear({ scope });
      } finally {
        await session.remove(key);
      }
      await local.remove(pending);
      await chrome.alarms.clear(alarm);
    } catch {
      await chrome.alarms.create(alarm, { delayInMinutes: 0.5 });
      throw Error();
    }
  }
  async function schedule(current: Lease) {
    const scheduled = await chrome.alarms.get(alarm);
    if (scheduled?.scheduledTime !== current.until)
      await chrome.alarms.create(alarm, { when: current.until });
    clearTimeout(timeout);
    timeout = setTimeout(
      () => run(restore),
      Math.max(0, current.until - Date.now()),
    );
  }
  async function restore() {
    const { [pending]: cleanup } = await local.get(pending);
    if (!cleanup) return;
    const current = (await session.get(key))[key] as Lease | undefined;
    const now = Date.now();
    // The marker survives a crash. A session lease must never survive
    // restarting the browser, losing the owner tab, or rolling the clock back.
    if (
      current &&
      Number.isSafeInteger(current.tabId) &&
      Number.isSafeInteger(current.until) &&
      current.until > now &&
      current.until - now <= duration
    ) {
      try {
        const tab = await chrome.tabs.get(current.tabId);
        const returning = tab.url?.startsWith(instagram + "/");
        if (
          !tab.incognito &&
          (returning || provider.test(tab.url || "")) &&
          (await settings()).mode === "standard"
        ) {
          lease = current;
          if (returning) return await endAfterReturn(current);
          return await schedule(current);
        }
      } catch {
        // Missing tab, settings or alarm. Fail closed.
      }
    }
    await revoke();
  }
  async function start(tabId: number) {
    if (lease || (await settings()).mode !== "standard") return;
    if ((await local.get(pending))[pending]) await revoke();
    const policy = await chrome.privacy.websites.thirdPartyCookiesAllowed.get(
      {},
    );
    if (
      policy.value !== false ||
      policy.levelOfControl !== "controlled_by_this_extension"
    )
      return;
    for (const site of [instagram, facebook]) {
      const { setting } = await rules.get({
        primaryUrl: site,
        secondaryUrl: site,
      });
      if (setting !== "allow") return;
    }
    const current = { tabId, until: Date.now() + duration };
    // Arm the cleanup before setting either direction. If either operation
    // fails, remove both rules. Do not change the general cookie preference.
    await local.set({ [pending]: true });
    try {
      await schedule(current);
      for (const [primaryUrl, secondaryUrl] of [
        [instagram, facebook],
        [facebook, instagram],
      ]) {
        await rules.set({
          primaryPattern: primaryUrl + ":443/*",
          secondaryPattern: secondaryUrl + ":443/*",
          setting: "allow",
          scope,
        });
        if ((await rules.get({ primaryUrl, secondaryUrl })).setting !== "allow")
          throw Error();
      }
      if (Date.now() >= current.until) throw Error();
      await session.set({ [key]: current });
      lease = current;
    } catch {
      await revoke();
      throw Error();
    }
  }

  // A click alone is insufficient, as is a direct visit to Facebook.
  // A short-lived intent never leaves worker memory or grants permissions.
  chrome.runtime.onMessage.addListener((m, sender) => {
    if (
      m?.cmd === "instagram-login-intent" &&
      topSite(sender) &&
      sender.tab?.incognito === false &&
      sender.tab.active &&
      sender.documentLifecycle === "active" &&
      loginPage.test(sender.url!)
    ) {
      intent = { tabId: sender.tab.id!, until: Date.now() + 15_000 };
    }
  });
  const nav = chrome.webNavigation;
  nav.onBeforeNavigate.addListener(({ tabId, frameId, url }) => {
    if (frameId !== 0 || intent?.tabId !== tabId) return;
    const selected = intent;
    intent = undefined;
    if (selected.until > Date.now() && handoff.test(url))
      run(() => start(tabId));
  });
  // Limit the return to the time needed by the callback and initial XHRs.
  async function endAfterReturn(current: Lease) {
    const until = Math.min(current.until, Date.now() + 6000);
    lease = { tabId: current.tabId, until };
    await schedule(lease);
    if (until !== current.until) await session.set({ [key]: lease });
  }

  // A redirect to a different site terminates the exception immediately.
  function navigate({
    tabId,
    frameId,
    url,
  }: {
    tabId: number;
    frameId: number;
    url: string;
  }) {
    if (frameId !== 0) return;
    const returning = url.startsWith(instagram + "/");
    const atProvider = provider.test(url);
    run(async () => {
      if (lease?.tabId !== tabId) return;
      if (lease.until <= Date.now() || (!returning && !atProvider))
        return revoke();
      if (!returning) return;
      try {
        await endAfterReturn(lease);
      } catch {
        await revoke();
      }
    });
  }
  nav.onCommitted.addListener(navigate);
  nav.onHistoryStateUpdated.addListener(navigate);
  function finish(tabId: number) {
    if (intent?.tabId === tabId) intent = undefined;
    run(async () => {
      if (lease?.tabId === tabId) await revoke();
    });
  }
  nav.onErrorOccurred.addListener(({ tabId, frameId }) => {
    if (frameId === 0) finish(tabId);
  });
  chrome.tabs.onRemoved.addListener(finish);
  chrome.tabs.onReplaced.addListener((_added, removed) => finish(removed));
  chrome.alarms.onAlarm.addListener((a) => {
    if (a.name === alarm) run(restore);
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (
      area === "local" &&
      changes.prefs &&
      ((changes.prefs.newValue as { mode?: string } | undefined)?.mode ??
        "standard") !== "standard"
    )
      run(async () => {
        if (lease) await revoke();
      });
  });
  run(restore);
}
