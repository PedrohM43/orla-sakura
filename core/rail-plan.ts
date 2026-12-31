import type { RailItem, RailState } from "./pane-api";

// Only stable app identifiers are saved. Paths, login state and titles
// belong to the app catalog, not to the arrangement.
export type Folder = { id: string; name: string; items: string[] };
export type RailPlan = { order: string[]; folders: Folder[] };
export type RailEdit =
  | { op: "create"; name: string }
  | { op: "rename"; id: string; name: string }
  | { op: "dissolve"; id: string }
  | { op: "move"; id: string; delta: -1 | 1 }
  | { op: "assign"; id: string; folder: string }
  | { op: "drop"; id: string; onto: string }
  | { op: "reset" };
export const railPlanKey = (space: string) => "orla.rail.v1:" + space;
export const privateWidthKey = "orla.privateRailWidth";
export const maxFolders = 12;

function cleanName(s: unknown) {
  if (typeof s !== "string" || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(s))
    return "";
  const name = s.trim().replace(/\s+/g, " ");
  return name.length <= 28 ? name : "";
}
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x) => typeof x === "string") : [];
}
export function normalizeRail(source: unknown, ids: string[]): RailPlan {
  const saved = source as Partial<RailPlan> | undefined;
  const root = new Set(ids);
  const folders: Folder[] = [];
  if (Array.isArray(saved?.folders))
    for (const f of saved.folders) {
      if (folders.length === maxFolders) break;
      const name = cleanName(f?.name);
      if (
        !name ||
        typeof f.id !== "string" ||
        !/^folder-[a-z0-9-]{1,64}$/.test(f.id) ||
        ids.includes(f.id) ||
        folders.some((x) => x.id === f.id)
      )
        continue;
      const items = strings(f.items).filter((k) => root.delete(k));
      folders.push({ id: f.id, name, items });
    }
  for (const f of folders) root.add(f.id);
  const order = strings(saved?.order).filter((k) => root.delete(k));
  return { order: [...order, ...root], folders };
}

// Rebuild under the profile lock using the latest catalog. A stale drag
// must never move another app that took over the old screen position.
export function editRail(
  source: unknown,
  ids: string[],
  action: RailEdit,
): RailPlan {
  const p = normalizeRail(source, ids);
  const folder = (id: string) => p.folders.find((x) => x.id === id);
  const parent = (id: string) => p.folders.find((x) => x.items.includes(id));
  const row = (id: string) => parent(id)?.items ?? p.order;
  const missing = "A barra mudou. Escolha o aplicativo novamente.";
  function remove(list: string[], id: string) {
    const i = list.indexOf(id);
    if (i < 0) throw Error(missing);
    list.splice(i, 1);
    return i;
  }
  if (!action || typeof action !== "object") throw Error(missing);
  switch (action.op) {
    case "reset":
      return normalizeRail(null, ids);
    case "create":
    case "rename": {
      const name = cleanName(action.name);
      if (!name) throw Error("Use um nome de 1 a 28 caracteres.");
      const f = action.op === "rename" ? folder(action.id) : undefined;
      if (action.op === "rename" && !f) throw Error(missing);
      if (
        p.folders.some(
          (x) => x !== f && x.name.toLowerCase() === name.toLowerCase(),
        )
      )
        throw Error("Já existe uma pasta com esse nome.");
      if (f) f.name = name;
      else {
        if (p.folders.length >= maxFolders)
          throw Error("Este espaço já tem 12 pastas.");
        const id = "folder-" + crypto.randomUUID();
        p.folders.push({ id, name, items: [] });
        p.order.unshift(id);
      }
      break;
    }
    case "dissolve": {
      const f = folder(action.id);
      if (!f) throw Error(missing);
      const at = remove(p.order, f.id);
      p.order.splice(at, 0, ...f.items);
      p.folders = p.folders.filter((x) => x !== f);
      break;
    }
    case "move": {
      const group = row(action.id),
        i = group.indexOf(action.id);
      if (i < 0 || ![-1, 1].includes(action.delta)) throw Error(missing);
      const j = i + action.delta;
      if (j >= 0 && j < group.length)
        [group[i], group[j]] = [group[j], group[i]];
      break;
    }
    case "assign": {
      const f = folder(action.folder);
      if (!ids.includes(action.id) || (action.folder !== "" && !f))
        throw Error(missing);
      const prior = parent(action.id);
      if (prior === f) break;
      remove(row(action.id), action.id);
      if (f) f.items.push(action.id);
      else p.order.splice(p.order.indexOf(prior!.id) + 1, 0, action.id);
      break;
    }
    case "drop": {
      const { id, onto } = action;
      if (id === onto) break;
      const from = row(id),
        to = row(onto);
      if (!from.includes(id) || !to.includes(onto)) throw Error(missing);
      if (folder(id) && to !== p.order)
        throw Error("Mova a pasta para um ícone fora dela.");
      const dest = folder(onto);
      const at = to.indexOf(onto);
      remove(from, id);
      if (dest && !folder(id)) dest.items.push(id);
      else to.splice(at, 0, id);
      break;
    }
    default:
      throw Error("Ação de organização inválida.");
  }
  return p;
}

export type RailIcon = RailItem & { folder?: Folder; child?: boolean };
export function railIcons(
  s: Pick<RailState, "apps" | "railPlan" | "expanded">,
  all = false,
): RailIcon[] {
  const apps = new Map(s.apps.map((a) => [a.id, a]));
  const plan = s.railPlan;
  if (!plan) return s.apps;
  const result: RailIcon[] = [];
  for (const id of plan.order) {
    const f = plan.folders.find((x) => x.id === id);
    if (f) {
      result.push({ id, name: f.name, host: "", folder: f });
      if (all || s.expanded === id)
        for (const key of f.items) {
          const item = apps.get(key);
          if (item) result.push({ ...item, child: true });
        }
    } else {
      const item = apps.get(id);
      if (item) result.push(item);
    }
  }
  return result;
}
