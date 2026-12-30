import { personalBlock, personalLimit } from "./personal";
import { belongsHere } from "../core/context";
import { profileOrPrivate, sessionStore } from "../core/session";
export const shieldPage = (id: number) => "orla-shield:" + id;
export type Counts = {
  ads: number;
  privacy: number;
  threat: number;
  other: number;
};
export const zero = (): Counts => ({ ads: 0, privacy: 0, threat: 0, other: 0 });
export const total = (c: Counts) => c.ads + c.privacy + c.threat + c.other;
export function category(
  id: string,
  n: number,
  allows: Record<string, Set<number>>,
): keyof Counts | undefined {
  if (allows[id]?.has(n)) return;
  id = id.replace(/_standalone$/, "");
  if (id === "privacy") return "privacy";
  if (
    id === "ads" ||
    id === "portuguese" ||
    id === "regional" ||
    id === "servers"
  )
    return "ads";
  if (id === "builtin") return n === 1 ? "ads" : "privacy";
  if (id === "threat") return "threat";
  if (id === "strict" && n !== 3) return "privacy";
  if (
    id === "community" ||
    id === "aggressive" ||
    (id === "_dynamic" &&
      (n === 2 || (n >= personalBlock && n < personalBlock + personalLimit)))
  )
    return "other";
}
declare const __ORLA_SHIELD_ALLOW__: Record<string, number[]>;
export function countBlocks() {
  const allows = Object.fromEntries(
    Object.entries(__ORLA_SHIELD_ALLOW__).map(([id, rules]) => [
      id,
      new Set(rules),
    ]),
  );
  const local = profileOrPrivate();
  const session = sessionStore();
  let aggregate = new Map<number, Counts>(),
    pending = new Map<number, Counts>(),
    timer: ReturnType<typeof setTimeout> | undefined;
  let tail = Promise.resolve();
  const serialize = (fn: () => Promise<void>) => {
    tail = tail.then(fn).catch(() => {});
  };
  // Never store page addresses, request URLs or filter matches. Page totals
  // live in extension session storage and reset on each top-level navigation.
  const reset = (id: number) => {
    pending.delete(id);
    serialize(() => session.remove(shieldPage(id)));
  };
  chrome.webNavigation.onBeforeNavigate.addListener((d) => {
    if (d.frameId === 0) reset(d.tabId);
  });
  chrome.tabs.onRemoved.addListener(reset);
  function merge(a: Counts | undefined, b: Counts) {
    const out = zero();
    for (const k of Object.keys(out) as (keyof Counts)[])
      out[k] = (Number(a?.[k]) || 0) + b[k];
    return out;
  }
  function flush() {
    timer = undefined;
    const batch = pending,
      delta = aggregate;
    pending = new Map();
    aggregate = new Map();
    serialize(async () => {
      // Count only events belonging to this split browser context.
      const regular = (
        await Promise.all(
          [...delta.keys()].map(async (id) => {
            try {
              return belongsHere(await chrome.tabs.get(id)) ? id : undefined;
            } catch {
              return;
            }
          }),
        )
      ).filter((id): id is number => id !== undefined);
      if (!regular.length) return;
      let incrementTotal = zero();
      for (const id of regular)
        incrementTotal = merge(incrementTotal, delta.get(id)!);
      const [profile, perTab] = await Promise.all([
        local.get("orlaShieldTotals"),
        session.get(regular.map(shieldPage)),
      ]);
      const updates: Record<string, Counts> = {};
      for (const id of regular) {
        const increment = batch.get(id);
        if (!increment) continue;
        const key = shieldPage(id);
        updates[key] = merge(perTab[key] as Counts | undefined, increment);
      }
      await Promise.all([
        local.set({
          orlaShieldTotals: merge(
            profile.orlaShieldTotals as Counts | undefined,
            incrementTotal,
          ),
        }),
        session.set(updates),
      ]);
    });
  }
  chrome.declarativeNetRequest.onRuleMatchedDebug?.addListener(
    ({ rule, request }) => {
      const which = category(rule.rulesetId, rule.ruleId, allows);
      if (!which || request.tabId < 0) return;
      const byTab = aggregate.get(request.tabId) ?? zero();
      byTab[which]++;
      aggregate.set(request.tabId, byTab);
      const counts = pending.get(request.tabId) ?? zero();
      counts[which]++;
      pending.set(request.tabId, counts);
      timer ??= setTimeout(flush, 500);
    },
  );
}
