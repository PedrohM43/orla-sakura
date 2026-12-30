import { settings } from "./settings";
import { topSite } from "./frame";
import { belongsHere, contentScope, isPrivate } from "./context";
import { profileOrPrivate, sessionStore } from "./session";

const instagram = "https://www.instagram.com";
const facebook = "https://www.facebook.com";
const loginPage =
  /^https:\/\/www\.instagram\.com\/(?:accounts\/login\/?)?(?:[?#]|$)/;
const handoff = /^https:\/\/www\.facebook\.com\/oidc\/?(?:[?#]|$)/;
const provider =
  /^https:\/\/www\.facebook\.com\/(?:oidc|login(?:\.php)?|dialog\/oauth|checkpoint|two_step_verification)(?:[/?#]|$)/;
const duration = 5 * 60_000;
const alarm = isPrivate
  ? "orla-instagram-expire-private"
  : "orla-instagram-expire";
const pending = "instagramLoginCleanup";
const key = "instagramLogin";
const scope = contentScope;
type Lease = { tabId: number; until: number };

// Only tabs with their own click and handoff join the current time window.
// Chromium applies a pair of content settings to the profile, not to a tab.
// Do not keep navigation URLs, login parameters, or cookie data.
export function trackInstagramLogin() {
  const rules = chrome.contentSettings.cookies;
  const session = sessionStore(),
    local = profileOrPrivate();
  const intents = new Map<number, number>();
  const leases = new Map<number, number>();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let queue = Promise.resolve();
  function run(operation: () => Promise<void>) {
    queue = queue.then(operation).catch(() => {
      console.warn("Orla: falha ao conferir a exceção de login.");
    });
  }
  async function revoke() {
    leases.clear();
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
  async function schedule() {
    const when = Math.min(...leases.values());
    const scheduled = await chrome.alarms.get(alarm);
    if (scheduled?.scheduledTime !== when)
      await chrome.alarms.create(alarm, { when });
    clearTimeout(timeout);
    timeout = setTimeout(() => run(restore), Math.max(0, when - Date.now()));
  }
  async function persist() {
    if (!leases.size) return revoke();
    try {
      await schedule();
      await session.set({
        [key]: Array.from(leases, ([tabId, until]) => ({ tabId, until })),
      });
    } catch {
      await revoke();
      throw Error();
    }
  }
  async function restore() {
    const { [pending]: cleanup } = await local.get(pending);
    if (!cleanup) {
      // The previous private worker could have been destroyed mid-login.
      // Never let an old exception outlive its isolated session state.
      if (isPrivate && !leases.size) {
        await rules.clear({ scope });
        await chrome.alarms.clear(alarm);
      }
      return;
    }
    const saved = (await session.get(key))[key] as Lease[] | undefined;
    const now = Date.now();
    leases.clear();
    if (!Array.isArray(saved) || (await settings()).mode !== "standard")
      return revoke();
    for (const current of saved) {
      if (
        !Number.isSafeInteger(current?.tabId) ||
        !Number.isSafeInteger(current.until) ||
        current.until <= now ||
        current.until - now > duration
      )
        continue;
      try {
        const tab = await chrome.tabs.get(current.tabId);
        const returning = tab.url?.startsWith(instagram + "/");
        if (belongsHere(tab) && (returning || provider.test(tab.url || "")))
          leases.set(
            current.tabId,
            returning ? Math.min(current.until, now + 6000) : current.until,
          );
      } catch {
        // Closed tabs cannot keep a profile-wide exception active.
      }
    }
    await persist();
  }
  async function start(tabId: number) {
    if ((await settings()).mode !== "standard" || leases.has(tabId)) return;
    if (!leases.size && (await local.get(pending))[pending]) await revoke();
    // In split mode the current context already owns the target profile.
    // Requesting another profile explicitly is denied by Chromium.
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
    // A concurrent tab can use only the remaining time, never renew it.
    if (leases.size) {
      const cap = Math.max(...leases.values());
      if (cap <= Date.now() || cap - Date.now() > duration) return revoke();
      leases.set(tabId, cap);
      return persist();
    }
    const until = Date.now() + duration;
    // Arm the cleanup before setting either direction. If either operation
    // fails, remove both rules. Do not change the general cookie preference.
    await local.set({ [pending]: true });
    try {
      leases.set(tabId, until);
      await schedule();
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
      if (Date.now() >= until) throw Error();
      await session.set({ [key]: [{ tabId, until }] });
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
      sender.tab &&
      belongsHere(sender.tab) &&
      sender.tab.active &&
      sender.documentLifecycle === "active" &&
      loginPage.test(sender.url!)
    ) {
      const now = Date.now();
      for (const [id, expires] of intents)
        if (expires <= now) intents.delete(id);
      intents.set(sender.tab.id!, now + 15_000);
    }
  });
  const nav = chrome.webNavigation;
  nav.onBeforeNavigate.addListener(({ tabId, frameId, url }) => {
    if (frameId !== 0) return;
    const expires = intents.get(tabId);
    intents.delete(tabId);
    if (expires && expires > Date.now() && handoff.test(url))
      run(() => start(tabId));
  });
  let notifying = false;
  async function notify(tabId: number) {
    if (notifying || !leases.has(tabId)) return;
    notifying = true;
    try {
      if (
        (await local.get("instagramNoticeSeen")).instagramNoticeSeen ||
        (leases.get(tabId) ?? 0) <= Date.now()
      )
        return;
      const result = await chrome.tabs.sendMessage(
        tabId,
        { cmd: "orla-login-notice" },
        { frameId: 0 },
      );
      if (result?.shown) await local.set({ instagramNoticeSeen: true });
    } catch {
      // A redirected document may disappear before acknowledging the notice.
    } finally {
      notifying = false;
    }
  }
  nav.onCompleted.addListener(({ tabId, frameId, url }) => {
    if (frameId || !(provider.test(url) || url.startsWith(instagram + "/")))
      return;
    // A frozen or slow page must never hold up the permission cleanup.
    void queue.then(() => notify(tabId));
  });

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
      const until = leases.get(tabId);
      if (!until) return;
      if (until <= Date.now() || (!returning && !atProvider))
        leases.delete(tabId);
      else if (returning) leases.set(tabId, Math.min(until, Date.now() + 6000));
      else return;
      await persist();
    });
  }
  nav.onCommitted.addListener(navigate);
  nav.onHistoryStateUpdated.addListener(navigate);
  function finish(tabId: number) {
    intents.delete(tabId);
    run(async () => {
      if (leases.delete(tabId)) await persist();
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
        intents.clear();
        if (leases.size) await revoke();
      });
  });
  run(restore);
}
