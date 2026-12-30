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
const permission: chrome.permissions.Permissions = {
  permissions: ["processes"],
};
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

export type Measures = { cpu?: number; ram?: number; network?: number };
export type ProcessRow = Measures & { tabId?: number };

// Count each renderer once. Ignore renderers shared with other windows or
// profiles, and keep those shared within this window on a separate line.
// A renderer shared by several tabs is never charged in full to each tab.
export function windowUsage(sample: Sample, ids: ReadonlySet<number>) {
  const groups = new Map<number | undefined, Reading[]>();
  const seen = new Set<number>();
  for (const proc of Object.values(sample)) {
    if (proc.type !== "renderer" || !proc.tasks.length || seen.has(proc.id))
      continue;
    const owners = new Set(proc.tasks.map((t) => t.tabId));
    if ([...owners].some((id) => id === undefined || !ids.has(id))) continue;
    seen.add(proc.id);
    const key = owners.size === 1 ? proc.tasks[0].tabId : undefined;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(proc);
  }
  return [...groups].map(([tabId, procs]): ProcessRow => ({
    tabId,
    cpu: sum(procs, "cpu"),
    ram: sum(procs, "privateMemory"),
    network: sum(procs, "network"),
  }));
}
export function measureTotal(values: Measures[], key: keyof Measures) {
  if (!values.length) return;
  let total = 0;
  for (const row of values) {
    const v = row[key];
    if (v === undefined || !Number.isFinite(v) || v < 0) return;
    total += v;
  }
  return total;
}
export type TileRow = Measures & { id: string };
export function tileUsage(raw: unknown): TileRow[] {
  if (!Array.isArray(raw)) return [];
  const groups = new Map<string, Measures[]>();
  for (const row of raw.slice(0, 256)) {
    if (
      typeof row?.id !== "string" ||
      !/^space-[a-z0-9_-]{1,64}-[0-3]$/i.test(row.id) ||
      !Number.isSafeInteger(row.ram) ||
      row.ram < 0
    )
      continue;
    if (!groups.has(row.id)) groups.set(row.id, []);
    groups.get(row.id)!.push({ ram: row.ram, cpu: row.cpu ?? undefined });
  }
  return [...groups].map(([id, rows]) => ({
    id,
    ram: measureTotal(rows, "ram"),
    cpu: measureTotal(rows, "cpu"),
  }));
}
export function observeWindow(
  ids: () => ReadonlySet<number>,
  consume: (rows: ProcessRow[]) => void,
) {
  const event = api()?.onUpdatedWithMemory;
  if (!event) return;
  const listener: Listener = (sample) => consume(windowUsage(sample, ids()));
  event.addListener(listener);
  return () => event.removeListener(listener);
}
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
