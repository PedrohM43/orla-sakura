import { change, overBudget, type Settings } from "./settings";

// Some Chromium channels expose the processes API only to development builds.
// Request it separately and keep a page-only fallback if it isn't available.
type Reading = {
  id: number;
  type: string;
  tasks: { tabId?: number }[];
  cpu?: number;
  network?: number;
  privateMemory?: number;
};
type Sample = Record<string, Reading>;
type Listener = (data: Sample) => void;
type Processes = {
  getProcessInfo: (ids: number[], memory: boolean) => Promise<Sample>;
  onUpdatedWithMemory: {
    addListener: (fn: Listener) => void;
    removeListener: (fn: Listener) => void;
  };
};
const api = () => (chrome as unknown as { processes?: Processes }).processes;
const permission: chrome.permissions.Permissions = { permissions: ["processes"] };
export async function monitor(on: boolean) {
  if (!on) {
    await change({ monitor: false, ramLimit: 0, processLimit: 0 });
    if (await chrome.permissions.contains(permission))
      await chrome.permissions.remove(permission);
    return;
  }
  if (!(await chrome.permissions.request(permission)))
    throw Error(
      "O monitor ficou desligado. O painel mantém as medidas da página.",
    );
  if (!api()?.onUpdatedWithMemory) {
    await chrome.permissions.remove(permission);
    throw Error("Esse motor não oferece estatísticas de processo.");
  }
  await change({ monitor: true });
}
function sum(data: Reading[], key: "cpu" | "network" | "privateMemory") {
  let total = 0;
  for (const item of data) {
    const value = item[key];
    if (value === undefined || !Number.isFinite(value) || value < 0)
      return undefined;
    total += value;
  }
  return total;
}
export function summarize(data: Sample, tabId: number) {
  const seen = new Map<number, Reading>();
  for (const p of Object.values(data)) {
    if (p.type === "renderer" && p.tasks.some((t) => t.tabId === tabId))
      seen.set(p.id, p);
  }
  const all = [...seen.values()];
  if (!all.length) return;
  // Never attribute the whole footprint of a shared renderer to each tab
  // when deciding which tabs can be put to sleep.
  const own = all.filter((p) => p.tasks.every((t) => t.tabId === tabId));
  return {
    count: all.length,
    ownCount: own.length,
    cpu: sum(all, "cpu"),
    network: sum(all, "network"),
    ram: sum(all, "privateMemory"),
    ownRam: sum(own, "privateMemory"),
  };
}
export type Usage = NonNullable<ReturnType<typeof summarize>>;
export function overProcessBudget(usage: Usage | undefined, p: Settings) {
  return !!(
    p.monitor &&
    usage &&
    ((p.processLimit > 0 && usage.ownCount > p.processLimit) ||
      overBudget(usage.ownRam, p.ramLimit))
  );
}
export async function underPressure(tabs: chrome.tabs.Tab[], p: Settings) {
  const ids = new Set<number>();
  if (!p.monitor || !(p.ramLimit > 0 || p.processLimit > 0)) return ids;
  try {
    const current = api();
    if (!current) return ids;
    const sample = await current.getProcessInfo([], p.ramLimit > 0);
    for (const { id } of tabs)
      if (id && overProcessBudget(summarize(sample, id), p)) ids.add(id);
  } catch {
    /* Permission revoked, unsupported build or browser closing. */
  }
  return ids;
}
export function observe(
  tabId: number,
  consume: (summary: Usage | undefined) => void,
) {
  const event = api()?.onUpdatedWithMemory;
  if (!event) return;
  const listener: Listener = (sample) => consume(summarize(sample, tabId));
  event.addListener(listener);
  return () => event.removeListener(listener);
}
