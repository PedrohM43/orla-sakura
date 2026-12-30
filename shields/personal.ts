// A small, explicit grammar shared by the editor, the page picker and the
// service worker. Only static subresource matches and display:none can be
// created. Reject unknown options, never silently widen a rule.
export const personalLimit = 300;
export const textLimit = 49152;
export const personalBlock = 1000;
export const personalAllow = 2000;
export type HideRule = { host: string; selector: string; keep: boolean };
const resources = {
  script: "script",
  image: "image",
  css: "stylesheet",
  stylesheet: "stylesheet",
  frame: "sub_frame",
  subdocument: "sub_frame",
  media: "media",
  font: "font",
  xhr: "xmlhttprequest",
  xmlhttprequest: "xmlhttprequest",
  ping: "ping",
  websocket: "websocket",
  object: "object",
  other: "other",
};
export function hostname(s: string) {
  return (
    s.length <= 253 &&
    s.includes(".") &&
    s.split(".").every((v) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(v))
  );
}
export function onHost(host: string, base: string) {
  return host === base || host.endsWith("." + base);
}
export function allowedSelector(s: string) {
  if (s.length > 260 || !s || /[^A-Za-z0-9._#>:() -]/.test(s)) return false;
  const pieces = s.split(/\s*>\s*/);
  if (pieces.length > 7) return false;
  // No sibling combinators, wildcards, :has, arbitrary pseudo-classes,
  // selectors for form values, URL loads or declaration bodies.
  for (const part of pieces) {
    if (
      !part ||
      /^(?:html|body|head|main|script|style|form|input|select|button|textarea|dialog|video|audio)(?:[.#:]|$)/i.test(
        part,
      )
    )
      return false;
    if (
      !/^(?:[a-zA-Z][a-zA-Z0-9_-]{0,50})?(?:[.#][a-zA-Z_][a-zA-Z0-9_-]{0,84}){0,5}(?::nth-of-type\([1-9]\d{0,3}\))?$/.test(
        part,
      ) ||
      part.startsWith(":")
    )
      return false;
  }
  return /[.#]/.test(s) || (pieces.length >= 2 && s.includes(":nth-of-type("));
}
export function parsePersonal(raw: string) {
  const network: chrome.declarativeNetRequest.Rule[] = [];
  const cosmetic: HideRule[] = [];
  if (typeof raw !== "string" || raw.length > textLimit)
    throw Error("O arquivo de filtros excede 48 mil caracteres.");
  const seen = new Set<string>();
  for (const [index, input] of raw.split(/\r?\n/).entries()) {
    const line = input.trim();
    if (!line || line.startsWith("!") || seen.has(line)) continue;
    seen.add(line);
    if (seen.size > personalLimit) throw Error("Use até 300 filtros pessoais.");
    const invalid = () =>
      new Error(
        "Confira a regra na linha " + (index + 1) + ". Nada foi alterado.",
      );
    if (line.length > 512) throw invalid();
    const hide = /^([^#]+)(#@#|##)(.+)$/.exec(line);
    if (hide) {
      const host = hide[1].toLowerCase(),
        selector = hide[3].trim();
      if (!hostname(host) || !allowedSelector(selector)) throw invalid();
      cosmetic.push({ host, selector, keep: hide[2] === "#@#" });
      continue;
    }
    const rule =
      /^(@@)?\|\|([a-z0-9.-]+)(\^|\/[a-z0-9._%~?=/*+&^:-]*)(?:\$([a-z0-9.,~|=-]+))?$/i.exec(
        line,
      );
    if (!rule || !hostname(rule[2].toLowerCase())) throw invalid();
    const host = rule[2].toLowerCase(),
      allow = !!rule[1];
    const condition: Record<string, unknown> =
      rule[3] === "^"
        ? { requestDomains: [host] }
        : { urlFilter: "||" + host + rule[3] };
    const types = new Set<string>();
    for (const value of rule[4] ? rule[4].split(",") : []) {
      if (Object.hasOwn(resources, value))
        types.add(resources[value as keyof typeof resources]);
      else if (
        ["third-party", "3p", "1p", "~third-party"].includes(value) &&
        !condition.domainType
      )
        condition.domainType =
          value === "3p" || value === "third-party"
            ? "thirdParty"
            : "firstParty";
      else if (value.startsWith("domain=") && !condition.initiatorDomains) {
        const domains = value.slice(7).toLowerCase().split("|");
        if (!domains.every(hostname)) throw invalid();
        condition.initiatorDomains = domains;
      } else throw invalid();
    }
    if (types.size) condition.resourceTypes = [...types];
    else condition.excludedResourceTypes = ["main_frame"];
    network.push({
      id: (allow ? personalAllow : personalBlock) + network.length,
      priority: allow ? 51 : 50,
      action: { type: allow ? "allow" : "block" },
      condition,
    } as chrome.declarativeNetRequest.Rule);
  }
  return { network, cosmetic };
}
export function personalID(id: number) {
  return (
    (id >= personalBlock && id < personalBlock + personalLimit) ||
    (id >= personalAllow && id < personalAllow + personalLimit)
  );
}
