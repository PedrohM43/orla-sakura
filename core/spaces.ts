import { profileOrPrivate, sessionStore } from "./session";
import { validLink } from "./settings";
import { collections, isCollection, type Collection } from "./space-sites";

export type Tool =
  | "home"
  | "agenda"
  | "notes"
  | "tasks"
  | "control"
  | "site"
  | "empty"
  | "reading"
  | "mail"
  | "live"
  | "chat"
  | "music";
export type Slot = { type: Tool; url?: string; label?: string };
export type Layout = 1 | 2 | 3 | 4;
export type Mode = "standard" | "gaming" | "saving";
export type Arrangement = {
  layout: Layout;
  // Placement is independent from the identity of each native controller.
  order: number[];
  slots: Slot[];
  x: number;
  y: number;
};
export type Space = Arrangement & {
  id: string;
  name: string;
  style: "personal" | "work" | "study" | "gaming" | "custom" | Collection;
  scene: number;
  mode: Mode;
  saved?: Arrangement;
  apps?: string[];
  tabs?: string[];
  restoreTabs?: boolean;
};
export type Spaces = { list: Space[]; recent: string };
export const spacesKey = "orla.spaces.v1";
export const activeKey = (owner: number) => "orla.activeSpace:" + owner;
export const modeKey = (owner: number) => "orla.game:" + owner;
export const controlKey = (owner: number) => "orla.showControl:" + owner;
export const suspendedKey = (owner: number) => "orla.manualDiscard:" + owner;
export function modeOf(value: unknown): Mode {
  return value === "gaming" || value === true
    ? "gaming"
    : value === "saving"
      ? "saving"
      : "standard";
}
export const notesKey = (id: string, slot: number) =>
  "orla.notes:" + id + ":" + slot;
const profiles = [
  [
    "personal",
    "Pessoal",
    3,
    1,
    ["home", "notes", "agenda", "tasks"],
    undefined,
  ],
  [
    "work",
    "Trabalho",
    4,
    3,
    ["tasks", "mail", "notes", "agenda"],
    ["whatsapp", "telegram", "muse"],
  ],
  [
    "study",
    "Estudos",
    5,
    2,
    ["reading", "notes", "tasks", "agenda"],
    ["muse", "telegram", "whatsapp"],
  ],
  [
    "gaming",
    "Gaming",
    7,
    3,
    ["live", "chat", "music", "notes"],
    ["discord", "muse", "telegram"],
  ],
  [
    "conversation",
    "Conversa",
    3,
    3,
    ["empty", "empty", "empty", "empty"],
    ["whatsapp", "instagram", "discord", "telegram", "muse"],
  ],
  ["cinema", "Cinema", 7, 3, ["empty", "empty", "empty", "empty"], undefined],
] as const;

// Keep keyboard numbers and stored slot IDs from 0.8.0, including all eight
// user-created spaces. The five mode buttons have their own display order.
export const maxSpaces = profiles.length + 8;
export const modeOrder = [
  "conversation",
  "work",
  "cinema",
  "gaming",
  "study",
] as const;

export function defaultsForSpaces(): Spaces {
  return {
    recent: "personal",
    list: profiles.map(([style, name, scene, layout, types, apps]) => ({
      id: style,
      name,
      style,
      scene,
      layout,
      x: style === "gaming" ? 60 : 50,
      y: style === "gaming" ? 53 : 50,
      mode:
        style === "gaming"
          ? "gaming"
          : style === "study"
            ? "saving"
            : "standard",
      order: [0, 1, 2, 3],
      slots: types.map((type, i): Slot =>
        isCollection(style) && i < 3
          ? { type: "site", url: collections[style][i].url }
          : { type },
      ),
      apps: apps ? [...apps] : undefined,
    })),
  };
}

export function siteAddress(text: string) {
  if (
    !text.trim() ||
    text.length > 2048 ||
    /[\p{Cc}\\\u202a-\u202e\u2066-\u2069]/u.test(text)
  )
    throw Error("Endereço inválido.");
  const url = new URL(validLink(text));
  if (
    url.protocol !== "https:" ||
    url.search ||
    url.hash ||
    url.href.length > 2048
  )
    throw Error(
      "Use HTTPS sem parâmetros de busca, credenciais ou fragmentos.",
    );
  return url.href;
}
export function spaceName(value: string) {
  const name = value.trim();
  if (
    !name ||
    name.length > 32 ||
    /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name)
  )
    throw Error("Escolha um nome com até 32 caracteres.");
  return name;
}
export function newSpace(name: string): Space {
  return {
    ...defaultsForSpaces().list[0],
    id: crypto.randomUUID(),
    style: "custom",
    name: spaceName(name),
  };
}
export const ratio = (n: number) =>
  Number.isFinite(n) ? Math.min(70, Math.max(30, Math.round(n))) : 50;
const safeId = (id: unknown): id is string =>
  typeof id === "string" && /^[a-z0-9_-]{1,64}$/i.test(id);
export const maxSpaceTabs = 12;
export function savedAddresses(values: unknown) {
  const urls = new Set<string>();
  if (Array.isArray(values))
    for (const value of values) {
      if (typeof value !== "string") continue;
      try {
        urls.add(siteAddress(value));
      } catch {
        continue;
      }
      if (urls.size === maxSpaceTabs) break;
    }
  return [...urls];
}
function slot(raw: Slot): Slot {
  if (raw?.type === "site" && typeof raw.url === "string") {
    try {
      return { type: "site", url: siteAddress(raw.url) };
    } catch {
      return { type: "empty" };
    }
  }
  if (
    [
      "notes",
      "tasks",
      "home",
      "agenda",
      "control",
      "empty",
      "reading",
      "mail",
      "live",
      "chat",
      "music",
    ].includes(raw?.type)
  )
    return { type: raw.type };
  return { type: "empty" };
}
// Save page identities and geometry only. Notes, tasks, mode, sessions and
// the list of tabs continue independently when a layout is restored.
export function arrangement(row: Arrangement): Arrangement {
  const order =
    Array.isArray(row.order) &&
    row.order.length === 4 &&
    [0, 1, 2, 3].every((n) => row.order.includes(n))
      ? [...row.order]
      : [0, 1, 2, 3];
  const seen = new Set<string>();
  const slots = order.map((_, i): Slot => {
    const next = slot(row.slots?.[i]);
    if (next.url) {
      if (seen.has(next.url)) return { type: "empty" };
      seen.add(next.url);
    }
    return next;
  });
  return {
    layout:
      row.layout === 4 || row.layout === 3 || row.layout === 2 ? row.layout : 1,
    order,
    slots,
    x: ratio(row.x),
    y: ratio(row.y),
  };
}
export function hasSavedLayout(space: Space) {
  return (
    !!space.saved &&
    JSON.stringify(arrangement(space)) === JSON.stringify(space.saved)
  );
}
export function swapPlaces(space: Space, from: number, to: number) {
  const first = space.order.indexOf(from),
    second = space.order.indexOf(to);
  if (
    first < 0 ||
    second < 0 ||
    first >= space.layout ||
    second >= space.layout
  )
    throw Error("Uma página mudou de posição. Tente novamente.");
  [space.order[first], space.order[second]] = [to, from];
}
export function sanitizeSpaces(raw: unknown): Spaces {
  const data = raw as Partial<Spaces>;
  if (!Array.isArray(data?.list)) return defaultsForSpaces();
  const list: Space[] = [];
  for (const row of data.list.slice(0, maxSpaces)) {
    if (
      !safeId(row?.id) ||
      list.some((s) => s.id === row.id) ||
      typeof row.name !== "string"
    )
      continue;
    let name: string;
    try {
      name = spaceName(row.name);
    } catch {
      continue;
    }
    const tabs = savedAddresses(row.tabs);
    list.push({
      id: row.id,
      name,
      style: profiles.find((p) => p[0] === row.id)?.[0] ?? "custom",
      ...(tabs.length ? { tabs, restoreTabs: row.restoreTabs === true } : {}),
      scene:
        Number.isInteger(row.scene) && row.scene >= 3 && row.scene <= 8
          ? row.scene
          : 3,
      ...arrangement(row),
      // Older workspaces inherit the standard policy, including legacy Gaming layouts.
      mode: modeOf(row.mode),
      ...(row.saved &&
      Array.isArray(row.saved.slots) &&
      row.saved.slots.length === 4
        ? { saved: arrangement(row.saved) }
        : {}),
      apps: Array.isArray(row.apps)
        ? [...new Set(row.apps.filter(safeId))].slice(0, 96)
        : undefined,
    });
  }
  if (!list.length) return defaultsForSpaces();
  // Old profiles have no conversation or cinema entry. Merge by stable ID.
  // A previously customized space called "Cinema" must not be overwritten.
  const recent = list.find((s) => s.id === data.recent)?.id ?? list[0].id;
  const names = new Set(list.map((s) => s.name.toLocaleLowerCase()));
  for (const builtin of defaultsForSpaces().list) {
    if (list.some((s) => s.id === builtin.id) || list.length >= maxSpaces)
      continue;
    const label = builtin.name;
    for (let i = 1; names.has(builtin.name.toLocaleLowerCase()); i++) {
      builtin.name = label + " · Orla" + (i === 1 ? "" : " " + i);
    }
    names.add(builtin.name.toLocaleLowerCase());
    list.push(builtin);
  }
  return {
    list,
    recent,
  };
}

export async function readSpaces() {
  return sanitizeSpaces((await profileOrPrivate().get(spacesKey))[spacesKey]);
}
export async function editSpaces(edit: (data: Spaces) => void) {
  return navigator.locks.request("orla-spaces", async () => {
    const data = await readSpaces();
    edit(data);
    const result = sanitizeSpaces(data);
    await profileOrPrivate().set({ [spacesKey]: result });
    return result;
  });
}
export function assignSlot(space: Space, index: number, next: Slot) {
  if (!Number.isInteger(index) || index < 0 || index > 3)
    throw Error("Página inválida.");
  if (next.type === "site") {
    const url = siteAddress(next.url ?? "");
    if (space.slots.some((slot, i) => i !== index && slot.url === url))
      throw Error(
        "Este endereço já está no espaço. Aumente o layout para ver todas as páginas.",
      );
    next = { type: "site", url };
  }
  space.slots[index] = slot(next);
}

// Reordering changes only the display order. Keep the native slot of every
// retained site, so it can keep its loaded page, scroll position and drafts.
export function configureSites(space: Space, addresses: string[]) {
  if (!isCollection(space.id) || addresses.length < 1 || addresses.length > 4)
    throw Error("Escolha de um a quatro sites.");
  const urls = addresses.map(siteAddress);
  if (new Set(urls).size !== urls.length)
    throw Error("Esse site já está na grade.");
  const indexes = urls.map((url) =>
    space.slots.findIndex((slot) => slot.type === "site" && slot.url === url),
  );
  const free = space.order.filter((i) => !indexes.includes(i));
  const order = indexes.map((i) => (i < 0 ? free.shift()! : i));
  const slots = space.slots.map((slot): Slot =>
    slot.type === "site" ? { type: "empty" } : slot,
  );
  urls.forEach((url, n) => {
    slots[order[n]] = { type: "site", url };
  });
  space.slots = slots;
  space.layout = urls.length as Layout;
  space.order = [...order, ...free];
}
export function arrangeSpace(space: Space, count: Layout, first?: number) {
  if (first !== undefined && space.order.includes(first)) {
    const i = space.order.indexOf(first);
    [space.order[0], space.order[i]] = [space.order[i], space.order[0]];
  }
  space.layout = count;
}
export async function activeSpace(owner: number) {
  const key = activeKey(owner);
  const id = (await sessionStore().get(key))[key];
  if (typeof id !== "string") return;
  return (await readSpaces()).list.find((s) => s.id === id);
}
export function visibleApps<T extends { id: string }>(
  list: T[],
  ids?: string[],
) {
  if (!ids) return list;
  const items = new Map(list.map((a) => [a.id, a]));
  return ids.flatMap((id) => (items.has(id) ? [items.get(id)!] : []));
}
