import { contentScope, isPrivate } from "./context";
import { profileOrPrivate } from "./session";
export const kinds = {
  camera: "Câmera",
  microphone: "Microfone",
  location: "Localização",
  clipboard: "Área de transferência",
  notifications: "Notificações",
};
export type Kind = keyof typeof kinds;
export type TemporaryRule = {
  kind: Kind;
  origin: string;
  until: number;
  action: "block" | "ask";
};
export const timer = isPrivate ? "orla-expire-private" : "orla-expire";
const key = "temporaryRules";
export const idOf = (r: TemporaryRule) => r.kind + "@" + r.origin;
export function secureOrigin(input: string) {
  const raw = input.trim();
  if (!raw || /\s|\*|\\/.test(raw))
    throw Error("Informe um endereço HTTPS exato.");
  const u = new URL(raw.includes("://") ? raw : "https://" + raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    !(u.hostname.includes(".") || u.hostname === "localhost") ||
    u.hostname.endsWith(".") ||
    u.hostname.startsWith(".") ||
    u.hostname.includes("..")
  )
    throw Error("É necessário um site HTTPS sem curingas nem credenciais.");
  return u.origin;
}
export function activeRules(raw: unknown, now: number): TemporaryRule[] {
  if (!Array.isArray(raw)) return [];
  const unique = new Map<string, TemporaryRule>();
  for (const r of raw.slice(0, 100)) {
    try {
      if (
        !r ||
        !Object.hasOwn(kinds, r.kind) ||
        !["block", "ask"].includes(r.action) ||
        !Number.isSafeInteger(r.until) ||
        r.until <= now ||
        r.until > now + 86400000 ||
        secureOrigin(r.origin) !== r.origin
      )
        continue;
      unique.set(idOf(r), r);
    } catch {}
  }
  return Array.from(unique.values()).sort((a, b) => a.until - b.until);
}
export async function storedRules() {
  const data = await profileOrPrivate().get(key);
  return activeRules(data[key], Date.now());
}
export type Edit =
  | { remove: string }
  | {
      add: {
        site: string;
        kind: Kind;
        minutes: number;
        action: "block" | "ask";
      };
    };
let chain = Promise.resolve();
export function refreshRules(edit?: Edit) {
  const step = chain.then(async () => {
    const now = Date.now();
    const source = (await profileOrPrivate().get(key))[key];
    let rules = activeRules(source, now);
    if (edit) {
      if ("remove" in edit)
        rules = rules.filter((r) => idOf(r) !== edit.remove);
      else {
        const { site, kind, minutes, action } = edit.add;
        if (
          !Object.hasOwn(kinds, kind) ||
          !["block", "ask"].includes(action) ||
          ![15, 60, 480, 1440].includes(minutes)
        )
          throw Error("Opção de permissão inválida.");
        const next = {
          kind,
          action,
          origin: secureOrigin(site),
          until: now + minutes * 60000,
        };
        rules = rules.filter((r) => idOf(r) !== idOf(next));
        if (rules.length >= 100)
          throw Error("Limite de 100 regras temporárias.");
        rules = activeRules([...rules, next], now);
      }
    }
    // This API clears this extension's settings only. Never grant unattended access.
    // A new split worker can start while the old off-the-record profile
    // is still being torn down. Reconcile only our own session-scoped
    // permissions even when the new temporary database is empty.
    if (!edit && !isPrivate && (!Array.isArray(source) || !source.length))
      return;
    if (isPrivate && !rules.length) await profileOrPrivate().remove(key);
    else await profileOrPrivate().set({ [key]: rules });
    if (rules.length)
      await chrome.alarms.create(timer, { when: rules[0].until });
    else await chrome.alarms.clear(timer);
    for (const kind of Object.keys(kinds) as Kind[]) {
      const setting = chrome.contentSettings[kind];
      await setting.clear({ scope: contentScope });
      for (const rule of rules.filter((r) => r.kind === kind)) {
        const u = new URL(rule.origin);
        await setting.set({
          primaryPattern:
            "https://" + u.hostname + ":" + (u.port || "443") + "/*",
          setting: rule.action,
          scope: contentScope,
        });
      }
    }
  });
  chain = step.catch(() => {});
  return step;
}
