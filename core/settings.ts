import { defaultKeys, defaultGestures } from "./customize";
import { playerDefaults, playerPreferences } from "./player-api";
import { clampRail, railWidth } from "./pane-layout";
import { palettes, type SceneMode, type Tone } from "./atmosphere";
export type Mode = "standard" | "strict" | "aggressive";
export type Link = { title: string; url: string; icon?: string };
export const starters: Link[] = [
  { title: "YouTube", url: "https://www.youtube.com/", icon: "youtube" },
  { title: "Gmail", url: "https://mail.google.com/", icon: "gmail" },
  { title: "GitHub", url: "https://github.com/", icon: "github" },
  { title: "Reddit", url: "https://www.reddit.com/", icon: "reddit" },
];
// Stable indexes preserve landscapes chosen in an earlier profile.
export const scenes = [
  { label: "Enseada", caption: "Farol da Enseada", style: "" },
  { label: "Crepúsculo", caption: "Crepúsculo", style: "" },
  { label: "Neblina", caption: "Neblina", style: "" },
  { label: "Sakura", caption: "Sakura", style: " sakura" },
  { label: "Luar", caption: "Luar", style: " sakura luar" },
  { label: "Sol", caption: "Céu de verão", style: " sakura solar" },
  { label: "Garoa", caption: "Chuva de dia", style: " sakura garoa" },
  { label: "Neon", caption: "Chuva à noite", style: " sakura neon" },
  { label: "Bruma", caption: "Céu encoberto", style: " sakura bruma" },
] as const;
export const panelWidthMin = 300;
export const panelWidthMax = 740;
export const defaults = {
  mode: "standard" as Mode,
  theme: "dark",
  scene: 3,
  sceneMode: "fixed" as SceneMode,
  manualPhoto: false,
  menuTone: "auto" as Tone | "auto",
  dock: true,
  siteRailHidden: false,
  slimRail: false,
  railPx: railWidth,
  smartFocus: true,
  railSide: "left" as "left" | "right",
  openSide: "right" as "left" | "right",
  panelPinned: true,
  panelWidth: 350,
  player: playerDefaults,
  links: starters,
  clock: true,
  showLinks: true,
  format24: true,
  engine: "DuckDuckGo",
  sleep: 30,
  exclude: [] as string[],
  trusted: [] as string[],
  adBlock: true,
  youtubeAds: true,
  hideAds: true,
  portugueseFilters: true,
  communityFilters: true,
  regionalFilters: true,
  serverFilters: true,
  personalFilters: "",
  pins: [] as Link[],
  clear: { history: false, cache: false, cookies: false, site: false },
  preload: false,
  gestures: false,
  motions: defaultGestures,
  keys: defaultKeys,
  css: "",
  translation: "local",
  accent: "#9653d8",
  round: 18,
  blocked: [] as string[],
  maxTabs: 0,
  heapLimit: 0,
  monitor: false,
  ramLimit: 0,
  processLimit: 0,
  fingerprint: true,
  threatProtection: true,
};
export type Settings = typeof defaults;
export function clampPanelWidth(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(panelWidthMax, Math.max(panelWidthMin, Math.round(value)))
    : defaults.panelWidth;
}
// Older profiles lack the integrated panel preferences. Keep the preferred
// width even when a particular window needs a narrower layout.
function normalizePanel(prefs: Settings) {
  for (const k of [
    "adBlock",
    "youtubeAds",
    "hideAds",
    "portugueseFilters",
    "communityFilters",
    "regionalFilters",
    "serverFilters",
  ] as const)
    if (typeof prefs[k] !== "boolean") prefs[k] = defaults[k];
  if (
    typeof prefs.personalFilters !== "string" ||
    prefs.personalFilters.length > 49152
  )
    prefs.personalFilters = "";
  if (!["fixed", "time", "weather", "photo"].includes(prefs.sceneMode))
    prefs.sceneMode = "fixed";
  if (prefs.sceneMode === "fixed" || prefs.sceneMode === "photo")
    prefs.manualPhoto = prefs.sceneMode === "photo";
  else prefs.manualPhoto = prefs.manualPhoto === true;
  if (!Object.hasOwn(palettes, prefs.menuTone)) prefs.menuTone = "auto";
  prefs.player = playerPreferences(prefs.player);
  prefs.slimRail = prefs.slimRail === true;
  prefs.railPx = clampRail(prefs.railPx);
  prefs.smartFocus = prefs.smartFocus !== false;
  if (prefs.railSide !== "left" && prefs.railSide !== "right")
    prefs.railSide = defaults.railSide;
  if (prefs.openSide !== "left" && prefs.openSide !== "right")
    prefs.openSide = defaults.openSide;
  if (typeof prefs.panelPinned !== "boolean")
    prefs.panelPinned = defaults.panelPinned;
  prefs.panelWidth = clampPanelWidth(prefs.panelWidth);
  return prefs;
}
// Only these settings change the network rules, privacy APIs or registered
// scripts. An appearance edit should not reconfigure every browser process.
export function changesPolicy(
  oldPrefs?: Partial<Settings>,
  newPrefs?: Partial<Settings>,
) {
  if (!newPrefs) return true;
  const before = { ...defaults, ...oldPrefs };
  const after = { ...defaults, ...newPrefs };
  for (const key of [
    "mode",
    "preload",
    "threatProtection",
    "fingerprint",
    "gestures",
    "adBlock",
    "youtubeAds",
    "hideAds",
    "portugueseFilters",
    "communityFilters",
    "regionalFilters",
    "serverFilters",
    "personalFilters",
  ] as const)
    if (before[key] !== after[key]) return true;
  for (const key of ["trusted", "blocked"] as const)
    if (
      !Array.isArray(before[key]) ||
      !Array.isArray(after[key]) ||
      before[key].length !== after[key].length ||
      before[key].some((v, i) => v !== after[key][i])
    )
      return true;
  return false;
}
export async function settings(): Promise<Settings> {
  const { prefs } = await chrome.storage.local.get("prefs");
  const result = { ...defaults, ...(prefs as Partial<Settings>) };
  // Earlier builds stored an absolute viewport edge for the app. Start
  // the relative layout beside the icons and retain the user's width.
  if (!(prefs as Partial<Settings> | undefined)?.openSide) {
    result.railSide = defaults.railSide;
    result.openSide = defaults.openSide;
    result.panelPinned = defaults.panelPinned;
  }
  if (!Number.isInteger(result.scene) || !scenes[result.scene])
    result.scene = defaults.scene;
  return normalizePanel(result);
}
// Resolve edits to a nested setting under the same lock as the write. Two
// panels may have rendered from older snapshots of the same preference.
export async function change(
  update: Partial<Settings> | ((latest: Settings) => Partial<Settings>),
) {
  await navigator.locks.request("orla-prefs", async () => {
    const latest = await settings();
    const patch = typeof update === "function" ? update(latest) : update;
    const prefs = normalizePanel({ ...latest, ...patch });
    await chrome.storage.local.set({
      prefs,
      ...(patch.clear ? { clearPending: prefs.clear } : {}),
    });
  });
}
export function validLink(input: string) {
  const raw = input.trim();
  if (!raw || /\s/.test(raw)) throw Error("Informe um endereço válido.");
  const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : "https://" + raw);
  if (
    !/^https?:$/.test(u.protocol) ||
    u.username ||
    u.password ||
    (!u.hostname.includes(".") &&
      u.hostname !== "localhost" &&
      !u.hostname.startsWith("["))
  )
    throw Error("Use um endereço HTTP ou HTTPS.");
  return u.href;
}
export function matches(host: string, list: string[]) {
  return list.some((x) => x === host || host.endsWith("." + x));
}
export const engines: Record<string, string> = {
  DuckDuckGo: "https://duckduckgo.com/?q=",
  Google: "https://www.google.com/search?q=",
  Bing: "https://www.bing.com/search?q=",
  Brave: "https://search.brave.com/search?q=",
  Startpage: "https://www.startpage.com/sp/search?query=",
};
export function destination(query: string, engine: string) {
  query = query.trim();
  if (!query) return "";
  try {
    return validLink(query);
  } catch {
    if (/^[a-z]+:/i.test(query) && !/^localhost:\d+/i.test(query))
      throw Error("Endereço inválido ou protocolo não permitido.");
    return (engines[engine] || engines.DuckDuckGo) + encodeURIComponent(query);
  }
}
export function overBudget(bytes: unknown, limitMiB: number) {
  return (
    typeof bytes === "number" &&
    Number.isFinite(bytes) &&
    limitMiB > 0 &&
    bytes >= limitMiB * 1048576
  );
}
export function canSleep(
  t: Partial<chrome.tabs.Tab>,
  s: Settings,
  now: number,
  early = false,
) {
  if (
    !s.sleep ||
    t.active ||
    t.pinned ||
    t.audible ||
    t.discarded ||
    t.highlighted ||
    t.autoDiscardable === false ||
    t.status !== "complete" ||
    !t.lastAccessed ||
    !t.url ||
    !/^https?:/.test(t.url) ||
    (t.splitViewId ?? -1) >= 0
  )
    return false;
  return (
    !matches(new URL(t.url).hostname, s.exclude) &&
    now - t.lastAccessed >= (early ? 2 : s.sleep) * 60000
  );
}
