import { keys, signed } from "./params.ts";
import { parsePersonal, personalID } from "./personal.ts";
import type { Settings } from "../core/settings";
export const baseRules = [
  {
    priority: 31,
    action: { type: "allow" },
    condition: {
      regexFilter: signed,
      resourceTypes: ["main_frame"],
      requestMethods: ["get"],
    },
  },
  {
    priority: 30,
    action: {
      type: "redirect",
      redirect: { transform: { queryTransform: { removeParams: keys } } },
    },
    condition: {
      urlFilter: "?",
      resourceTypes: ["main_frame"],
      requestMethods: ["get"],
    },
  },
  {
    // Pausing the ad blocker on a site does not opt out of GPC or DNT.
    priority: 105,
    action: {
      type: "modifyHeaders",
      requestHeaders: [
        { header: "sec-gpc", operation: "set", value: "1" },
        { header: "dnt", operation: "set", value: "1" },
      ],
    },
    condition: {
      urlFilter: "|https://",
      resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest"],
    },
  },
];
export const builtinRules = [
  {
    priority: 10,
    action: { type: "block" },
    condition: {
      requestDomains: [
        "doubleclick.net",
        "googlesyndication.com",
        "adservice.google.com",
        "ads.orla.test",
      ],
      excludedResourceTypes: ["main_frame"],
    },
  },
  {
    priority: 10,
    action: { type: "block" },
    condition: {
      requestDomains: ["google-analytics.com"],
      excludedResourceTypes: ["main_frame"],
    },
  },
  {
    priority: 10,
    action: { type: "block" },
    condition: { urlFilter: "||facebook.com/tr?", domainType: "thirdParty" },
  },
  {
    priority: 10,
    action: { type: "block" },
    condition: {
      urlFilter: "||connect.facebook.net/*/fbevents.js",
      domainType: "thirdParty",
    },
  },
];
export const strictRules = [
  {
    priority: 15,
    action: { type: "block" },
    condition: { resourceTypes: ["ping"] },
  },
  {
    priority: 15,
    action: { type: "block" },
    condition: {
      domainType: "thirdParty",
      requestDomains: [
        "googletagmanager.com",
        "hotjar.com",
        "clarity.ms",
        "segment.com",
        "sentry.io",
        "mixpanel.com",
        "scorecardresearch.com",
        "tiktok.com",
        "connect.facebook.net",
      ],
    },
  },
  {
    priority: 26,
    action: {
      type: "modifyHeaders",
      requestHeaders: [
        "sec-ch-ua-platform-version",
        "sec-ch-ua-arch",
        "sec-ch-device-memory",
        "sec-ch-ua-model",
        "sec-ch-ua-bitness",
        "sec-ch-ua-full-version-list",
      ].map((header) => ({ header, operation: "remove" })),
    },
    condition: { urlFilter: "|https://", excludedResourceTypes: ["websocket"] },
  },
];
export const aggressiveRules = [
  {
    priority: 16,
    action: { type: "block" },
    condition: {
      domainType: "thirdParty",
      resourceTypes: ["sub_frame", "object", "font", "websocket"],
    },
  },
];
export async function applyPolicy(s: Settings, full = false) {
  const nativeLists = s.adBlock && !full;
  const dnr = chrome.declarativeNetRequest;
  const levels = ["strict", "aggressive"];
  const enableRulesetIds = levels.slice(
    0,
    s.mode === "standard" ? 0 : s.mode === "strict" ? 1 : 2,
  );
  const disableRulesetIds = levels.slice(enableRulesetIds.length);
  (s.threatProtection ? enableRulesetIds : disableRulesetIds).push("threat");
  (nativeLists ? enableRulesetIds : disableRulesetIds).push(
    "builtin",
    "ads",
    "privacy",
  );
  (nativeLists && s.portugueseFilters
    ? enableRulesetIds
    : disableRulesetIds
  ).push("portuguese");
  (nativeLists && s.communityFilters
    ? enableRulesetIds
    : disableRulesetIds
  ).push("community");
  (nativeLists && s.regionalFilters
    ? enableRulesetIds
    : disableRulesetIds
  ).push("regional");
  (nativeLists && s.serverFilters ? enableRulesetIds : disableRulesetIds).push(
    "servers",
  );
  for (const { id } of chrome.runtime.getManifest().declarative_net_request
    ?.rule_resources ?? []) {
    if (!id.endsWith("_standalone")) continue;
    const source = id.slice(0, -"_standalone".length);
    (!s.communityFilters && enableRulesetIds.includes(source)
      ? enableRulesetIds
      : disableRulesetIds
    ).push(id);
  }
  // Avoid re-indexing or rewriting the stored policy on an unchanged startup.
  // Read the browser's state instead of caching an assumed configuration.
  const [enabled, dynamic] = await Promise.all([
    dnr.getEnabledRulesets(),
    dnr.getDynamicRules(),
  ]);
  const enable = enableRulesetIds.filter((id) => !enabled.includes(id));
  const disable = disableRulesetIds.filter((id) => enabled.includes(id));
  if (enable.length || disable.length)
    await dnr.updateEnabledRulesets({
      enableRulesetIds: enable,
      disableRulesetIds: disable,
    });
  const addRules: chrome.declarativeNetRequest.Rule[] = [];
  if (s.trusted.length)
    addRules.push({
      id: 1,
      priority: 100,
      // Match every request against its top-level site. With allowAllRequests
      // the first parser-discovered resource can precede the newly committed
      // frame's allowlist state. A per-request rule also stops applying when
      // an exception is revoked on an already open page.
      action: { type: dnr.RuleActionType.ALLOW },
      condition: {
        topDomains: s.trusted,
        resourceTypes: Object.values(dnr.ResourceType),
      },
    });
  if (s.blocked.length)
    addRules.push({
      id: 2,
      priority: 110,
      action: { type: "block" as any },
      condition: {
        requestDomains: s.blocked,
        // Chromium excludes main frames when resourceTypes is omitted. An
        // explicit user block also covers new transports such as WebSocket.
        resourceTypes: Object.values(dnr.ResourceType),
      },
    });
  if (s.adBlock && s.personalFilters)
    addRules.push(...parsePersonal(s.personalFilters).network);
  const removeRuleIds = dynamic
    .filter((r) => r.id === 1 || r.id === 2 || personalID(r.id))
    .map((r) => r.id);
  if (addRules.length || removeRuleIds.length)
    await dnr.updateDynamicRules({ removeRuleIds, addRules });
}
