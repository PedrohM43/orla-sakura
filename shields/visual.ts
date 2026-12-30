import type { Settings } from "../core/settings";
import { onHost, parsePersonal, type HideRule } from "./personal";

export type VisualList = {
  generic: string[];
  sites: Record<string, [string[], string[], boolean, boolean]>;
};
export type VisualIndex = Record<
  "ads" | "privacy" | "portuguese" | "community" | "regional",
  VisualList
>;
export type VisualPrefs = Pick<
  Settings,
  | "adBlock"
  | "hideAds"
  | "trusted"
  | "portugueseFilters"
  | "communityFilters"
  | "regionalFilters"
  | "personalFilters"
>;

const builtIn = [
  "ins.adsbygoogle",
  "div[id^='div-gpt-ad-']",
  "iframe[id^='google_ads_iframe_']",
  "iframe[id^='aswift_'][name^='aswift_']",
  "[data-ad-client][data-ad-slot]",
  "[data-ad-status='unfilled']",
  "ins[data-ad-format][data-ad-client]",
];
const videoAds = [
  "ytd-ad-slot-renderer",
  "ytd-display-ad-renderer",
  "ytd-in-feed-ad-layout-renderer",
  "ytd-promoted-sparkles-web-renderer",
  "ytd-companion-slot-renderer",
  "ytd-rich-item-renderer:has(ytd-ad-slot-renderer)",
  "ytm-promoted-sparkles-web-renderer",
  "ytd-banner-promo-renderer",
];
function css(selectors: string[]) {
  const chunks: string[] = [];
  // Let Blink index classes and IDs instead of walking a huge :is() list
  // for every DOM node. Isolate unfamiliar syntax one selector at a time
  // so a malformed selector can never suppress its valid neighbours.
  for (let n = 0; n < selectors.length; n += 96) {
    const parts = selectors
      .slice(n, n + 96)
      .map((s) =>
        /^[.#][a-zA-Z_][a-zA-Z0-9_-]*$/.test(s) ? s : ":is(" + s + ")",
      );
    chunks.push(parts.join(",") + "{display:none!important}");
  }
  return chunks.join("\n");
}
const cached = new WeakMap<VisualList, string>();
function common(list: VisualList, keep: Set<string>) {
  if (keep.size) return css(list.generic.filter((s) => !keep.has(s)));
  let sheet = cached.get(list);
  if (sheet === undefined) {
    sheet = css(list.generic);
    cached.set(list, sheet);
  }
  return sheet;
}
export function visualCSS(
  index: VisualIndex,
  p: VisualPrefs,
  host: string,
  topHost: string,
  personal?: HideRule[],
) {
  if (
    !p.adBlock ||
    !host ||
    !topHost ||
    p.trusted.some((h) => onHost(topHost, h))
  )
    return "";
  const hide = new Set<string>(),
    keep = new Set<string>();
  const manual = (personal ?? parsePersonal(p.personalFilters).cosmetic).filter(
    (r) => onHost(host, r.host),
  );
  if (p.hideAds) {
    const lists = [index.ads, index.privacy];
    if (p.portugueseFilters) lists.push(index.portuguese);
    if (p.communityFilters) lists.push(index.community);
    if (p.regionalFilters) lists.push(index.regional);
    let generic = !/^(localhost$|127\.|192\.168\.|10\.|\[::1\]$)/.test(host),
      skip = false;
    const hosts = [host, ""];
    for (let part = host; part.includes(".");) {
      part = part.slice(part.indexOf(".") + 1);
      if (part.includes(".")) hosts.push(part);
    }
    for (const list of lists)
      for (const scope of hosts) {
        if (!Object.hasOwn(list.sites, scope)) continue;
        const [include, except, noGeneric, noCosmetic] = list.sites[scope];
        if (noGeneric) generic = false;
        if (noCosmetic) skip = true;
        for (const selector of include) hide.add(selector);
        for (const selector of except) keep.add(selector);
      }
    if (!skip) {
      if (onHost(host, "youtube.com")) for (const s of videoAds) hide.add(s);
      if (generic) for (const s of builtIn) hide.add(s);
      // A user's deliberate selection wins over a list exception.
      for (const r of manual)
        if (!r.keep) {
          hide.add(r.selector);
          keep.delete(r.selector);
        }
      for (const r of manual) if (r.keep) keep.add(r.selector);
      for (const selector of keep) hide.delete(selector);
      return (
        (generic ? lists.map((l) => common(l, keep)).join("\n") : "") +
        "\n" +
        css([...hide])
      );
    }
    // A matching $elemhide exception cancels all community selectors for
    // this document, including ones accumulated from an earlier list.
    hide.clear();
    keep.clear();
  }
  for (const rule of manual) (rule.keep ? keep : hide).add(rule.selector);
  for (const s of keep) hide.delete(s);
  return css([...hide]);
}
