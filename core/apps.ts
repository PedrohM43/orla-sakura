import { belongsHere, isPrivate } from "./context";
import { profileOrPrivate } from "./session";
import { assistantSites } from "./companion";
// Applications are loaded only into the integrated view on request. No
// requests are issued on startup or merely to render icons in the dock.
export type AppLink = { id: string; name: string; url: string };
export const socialApps: AppLink[] = [
  { id: "whatsapp", name: "WhatsApp", url: "https://web.whatsapp.com/" },
  { id: "instagram", name: "Instagram", url: "https://www.instagram.com/" },
  { id: "discord", name: "Discord", url: "https://discord.com/app" },
  { id: "x", name: "X", url: "https://x.com/" },
  { id: "telegram", name: "Telegram", url: "https://web.telegram.org/" },
  assistantSites[0],
];
const trusted = new Map(
  [...socialApps, ...assistantSites].map(({ id, url }) => [id, url]),
);
const controls = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u;

function validated({ id, name, url }: AppLink): AppLink {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/i.test(id))
    throw Error("Identificador de aplicativo inválido.");
  if (typeof name !== "string" || !name.trim() || controls.test(name))
    throw Error("Informe o nome do aplicativo.");
  const raw = typeof url === "string" ? url.trim() : "";
  const invalid = "Use um endereço HTTPS válido sem usuário nem senha.";
  if (
    !raw ||
    /[\s\\]/u.test(raw) ||
    controls.test(raw) ||
    /^[/?#]/.test(raw) ||
    (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && !/^https:\/\//i.test(raw))
  )
    throw Error(invalid);
  let address: URL;
  try {
    const complete = /^https:\/\//i.test(raw) ? raw : "https://" + raw;
    if (
      /^https:\/\/[/?#]/i.test(complete) ||
      /^https:\/\/[^/?#]*@/i.test(complete)
    )
      throw Error(invalid);
    address = new URL(complete);
  } catch {
    throw Error(invalid);
  }
  if (
    address.protocol !== "https:" ||
    address.username ||
    address.password ||
    address.hostname.startsWith(".") ||
    address.hostname.includes("..") ||
    (!address.hostname.includes(".") &&
      address.hostname !== "localhost" &&
      !address.hostname.startsWith("[")) ||
    (trusted.has(id) && trusted.get(id) !== address.href)
  )
    throw Error(invalid);
  return { id, name: name.trim(), url: address.href };
}

export function makeApp(name: string, url: string): AppLink {
  return validated({ id: "custom-" + crypto.randomUUID(), name, url });
}

// Show only a site's HTTPS origin in the picker, never a tab title, private
// URL, conversation path, access token or fragment. Store nothing on discovery.
export function appOrigins(
  tabs: { url?: string; incognito?: boolean; active?: boolean }[],
  apps: AppLink[],
) {
  const seen = new Set(apps.map((app) => new URL(app.url).origin));
  const result: { host: string; url: string }[] = [];
  for (const tab of tabs) {
    if (!tab.url || !belongsHere(tab)) continue;
    try {
      const site = new URL(tab.url);
      if (
        site.protocol !== "https:" ||
        site.username ||
        site.password ||
        seen.has(site.origin)
      )
        continue;
      const root = validated({ id: "site", name: site.host, url: site.origin });
      seen.add(site.origin);
      const entry = { host: site.host, url: root.url };
      if (tab.active) result.unshift(entry);
      else result.push(entry);
    } catch {
      // Ignore internal, incomplete or unsupported addresses.
    }
  }
  return result;
}

function cleanList(input: AppLink[], strict: boolean) {
  const result: AppLink[] = [];
  const ids = new Set<string>(),
    urls = new Set<string>();
  for (const item of input) {
    try {
      const app = validated(item);
      if (ids.has(app.id) || urls.has(app.url))
        throw Error("Este aplicativo já está na barra.");
      ids.add(app.id);
      urls.add(app.url);
      result.push(app);
    } catch (e) {
      // Ignore a damaged entry when reading, without rewriting stored data.
      if (strict) throw e;
    }
  }
  return result;
}

export async function getApps(): Promise<AppLink[]> {
  if (isPrivate) {
    const local = (await profileOrPrivate().get("apps")).apps;
    if (Array.isArray(local)) return cleanList(local, false);
  }
  const { apps } = await chrome.storage.local.get("apps");
  return cleanList(Array.isArray(apps) ? apps : socialApps, false);
}

// Every instance of the manager (new tabs, other windows and the side panel)
// sees a snapshot. Apply changes to the newest list under one profile lock.
export type AppEdit = (current: AppLink[]) => AppLink[];
export async function saveApps(edit: AppEdit | AppLink[]): Promise<void> {
  await navigator.locks.request("orla-app-list", async () => {
    const next = typeof edit === "function" ? edit(await getApps()) : edit;
    const clean = cleanList(next, true);
    await profileOrPrivate().set({ apps: clean });
  });
}
export const moveApp =
  (id: string, by: -1 | 1): AppEdit =>
  (current) => {
    const index = current.findIndex((item) => item.id === id);
    const target = index + by;
    if (index < 0 || target < 0 || target >= current.length) return current;
    const next = current.slice();
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  };

// Match a service without exposing its full path to the rail.
type Tab = chrome.tabs.Tab;
export function match(app: AppLink, tab: Tab) {
  const raw = tab.pendingUrl || tab.url;
  if (!raw) return false;
  if (raw === app.url) return true;
  try {
    // A service at the origin root often navigates to a thread or inbox.
    // Keep explicitly saved subpaths, queries and fragments distinct.
    const current = new URL(raw);
    const saved = new URL(app.url);
    return (
      current.protocol === "https:" &&
      current.origin === saved.origin &&
      (trusted.has(app.id) ||
        (saved.pathname === "/" && !saved.search && !saved.hash))
    );
  } catch {
    return false;
  }
}
