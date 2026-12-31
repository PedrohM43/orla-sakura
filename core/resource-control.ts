import { belongsHere } from "./context";
import { canSleep, overBudget, settings, type Settings } from "./settings";
import { modeKey, modeOf, suspendedKey, type Mode } from "./spaces";
import { sessionStore } from "./session";
import { underPressure } from "./processes";
import { returnKey, type ReturnPoint } from "./space-return";

// No mode enables a setting the user disabled. The gaming preset has the
// existing two-minute floor. Economy shortens the normal idle interval.
export function policyFor(p: Settings, mode: Mode): Settings {
  if (!p.sleep || mode === "standard") return p;
  return { ...p, sleep: Math.min(p.sleep, mode === "gaming" ? 2 : 5) };
}

type Session = Record<string, unknown>;
export function protectedTab(state: Session, id: number, owner?: number) {
  return (
    (owner !== undefined &&
      (state[returnKey(owner)] as ReturnPoint | undefined)?.origin === id) ||
    state["player-owner:" + id] !== undefined ||
    Object.entries(state).some(
      ([k, v]) => k.startsWith("busy:" + id + ":") && v,
    )
  );
}

// The automatic sweep and the Control button share the same guards. The
// manual invocation is restricted to the caller's window and returns only
// the tab IDs Chrome actually discarded, never their URLs or form contents.
export async function releaseIdle(owner?: number): Promise<number[]> {
  return navigator.locks.request("orla-discard", async () => {
    const p = await settings(),
      now = Date.now();
    if (!p.sleep) return [];
    const manual = owner !== undefined;
    const live = (await chrome.tabs.query(manual ? { windowId: owner } : {}))
      .filter(
        (t) =>
          belongsHere(t) && !t.discarded && (!manual || t.windowId === owner),
      )
      .sort((a, b) => (a.lastAccessed || 0) - (b.lastAccessed || 0));
    const modes = await sessionStore().get([
      ...new Set(live.map((t) => modeKey(t.windowId))),
    ]);
    const candidates = live.filter((t) => canSleep(t, p, now, true));
    const pressure =
      !manual && candidates.length
        ? await underPressure(candidates, p)
        : new Set<number>();
    const released: number[] = [];
    for (const tab of live) {
      const policy = policyFor(p, modeOf(modes[modeKey(tab.windowId)]));
      const fast =
        manual ||
        (p.maxTabs > 0 && live.length - released.length > p.maxTabs) ||
        pressure.has(tab.id || 0);
      if (
        !tab.id ||
        tab.pendingUrl ||
        !canSleep(tab, policy, now, fast || p.heapLimit > 0)
      )
        continue;
      try {
        if (protectedTab(await sessionStore().get(null), tab.id, tab.windowId))
          continue;
        const info = await chrome.tabs.sendMessage(
          tab.id,
          { cmd: "metrics" },
          { frameId: 0 },
        );
        if (!info || info.changed || info.playing) continue;
        const early = fast || overBudget(info.heap, p.heapLimit);
        if (!canSleep(tab, policy, now, early)) continue;
        // An input, navigation, move to another window or activation during
        // the asynchronous probe invalidates the user's original selection.
        const fresh = await chrome.tabs.get(tab.id);
        if (
          !belongsHere(fresh) ||
          fresh.pendingUrl ||
          fresh.windowId !== tab.windowId ||
          fresh.url !== tab.url ||
          !canSleep(fresh, policy, Date.now(), early) ||
          protectedTab(await sessionStore().get(null), tab.id, tab.windowId)
        )
          continue;
        const result = await chrome.tabs.discard(tab.id);
        // Chromium may replace the tab's WebContents on discard. The
        // returned replacement, not the pre-discard id, can be reloaded.
        if (
          result?.discarded &&
          result.id &&
          result.windowId === tab.windowId &&
          belongsHere(result)
        )
          released.push(result.id);
      } catch {
        /* closed or ineligible */
      }
    }
    if (owner !== undefined && released.length) {
      const key = suspendedKey(owner);
      const prior = await recoverable(owner);
      await sessionStore().set({
        [key]: [...new Set([...prior, ...released])],
      });
    }
    return released;
  });
}

export async function recoverable(owner: number) {
  const key = suspendedKey(owner);
  const record = (await sessionStore().get(key))[key];
  if (!Array.isArray(record)) return [];
  const tabs = await chrome.tabs.query({ windowId: owner, discarded: true });
  return tabs.flatMap((t) =>
    t.id && t.windowId === owner && belongsHere(t) && record.includes(t.id)
      ? [t.id]
      : [],
  );
}
export async function wakeReleased(owner: number, ids: readonly number[]) {
  return navigator.locks.request("orla-discard", async () => {
    let count = 0;
    const selected = new Set(ids);
    for (const id of await recoverable(owner)) {
      if (!selected.has(id)) continue;
      try {
        const tab = await chrome.tabs.get(id);
        if (
          tab.windowId !== owner ||
          !belongsHere(tab) ||
          !tab.discarded ||
          tab.pendingUrl
        )
          continue;
        await chrome.tabs.reload(id);
        if (!(await chrome.tabs.get(id)).discarded) count++;
      } catch {
        /* closed or moved in the meantime */
      }
    }
    await sessionStore().set({
      [suspendedKey(owner)]: await recoverable(owner),
    });
    return count;
  });
}
