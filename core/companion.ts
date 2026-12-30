import type { AppLink } from "./apps";
import type { Forecast } from "./atmosphere";
import { recent, wet } from "./atmosphere";

// A fixed catalog. Only the name and id leave the extension UI. A chat
// is never prefetched, and no prompt, avatar or page URL is put in a link.
export const assistantSites = [
  { id: "muse", name: "Muse", url: "https://muse.ai/" },
  { id: "ai-chatgpt", name: "ChatGPT", url: "https://chatgpt.com/" },
  { id: "ai-gemini", name: "Gemini", url: "https://gemini.google.com/app" },
  { id: "ai-claude", name: "Claude", url: "https://claude.ai/" },
  { id: "ai-copilot", name: "Copilot", url: "https://copilot.microsoft.com/" },
] as const satisfies readonly AppLink[];

export const assistantSite = (id: unknown) =>
  assistantSites.find((app) => app.id === id);
export type Assistant = (typeof assistantSites)[number]["id"] | "ollama";
export const roles = ["base", "happy", "rest", "rain"] as const;
export type Portrait = (typeof roles)[number];
export const mascots = [
  { id: "nox", name: "Nox", kind: "Coruja maga", gait: "hop" },
  { id: "lume", name: "Lume", kind: "Gato estelar", gait: "step" },
  { id: "kitsu", name: "Kitsu", kind: "Raposa de fogo", gait: "step" },
  { id: "sora", name: "Sora", kind: "Dragão de jade", gait: "fly" },
  { id: "mochi", name: "Mochi", kind: "Axolote sakura", gait: "hop" },
  { id: "byte", name: "Byte", kind: "Robô musical", gait: "fly" },
] as const;
export type Mascot = (typeof mascots)[number]["id"];
export const character = (id: unknown) =>
  mascots.find((m) => m.id === id) ?? mascots[0];
export type Companion = {
  avatar: Mascot | "custom";
  enabled: boolean;
  name: string;
  nickname: string;
  assistant: Assistant;
  model: string;
  mode: "mini" | "friend" | "scene";
  side: "left" | "center" | "right";
  size: number;
  round: boolean;
  motion: boolean;
  roam: boolean;
};
export const initialCompanion: Companion = {
  avatar: "nox",
  enabled: false,
  name: "Nox",
  nickname: "",
  assistant: "muse",
  model: "",
  mode: "friend",
  side: "center",
  size: 100,
  round: false,
  motion: true,
  roam: true,
};
export function shortName(value: unknown) {
  if (typeof value !== "string") return "";
  return Array.from(
    value
      .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ")
      .trim()
      .replace(/\s+/gu, " "),
  )
    .slice(0, 24)
    .join("");
}
export function localModel(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[a-zA-Z0-9][\w.:/-]{0,126}$/.test(value) &&
    !value.includes("..") &&
    !/cloud/i.test(value)
  );
}
export function readCompanion(value: unknown, hasPhoto?: boolean): Companion {
  const data =
    value && typeof value === "object"
      ? (value as Partial<Omit<Companion, "mode">> & { mode?: unknown })
      : {};
  // Older profiles stored the photo separately and used "off" as a size.
  // Adopt Nox for the former default without overwriting a personal portrait.
  const avatar =
    (hasPhoto && data.avatar === undefined) ||
    (hasPhoto !== false && data.avatar === "custom")
      ? "custom"
      : character(data.avatar).id;
  const name = shortName(data.name);
  const legacyDefault = !data.avatar && avatar !== "custom" && name === "Lume";
  return {
    avatar,
    enabled: data.enabled === true && data.mode !== "off",
    name: !name || legacyDefault ? character(avatar).name : name,
    nickname: shortName(data.nickname),
    assistant:
      data.assistant === "ollama"
        ? "ollama"
        : (assistantSite(data.assistant)?.id ?? "muse"),
    model: localModel(data.model) ? data.model : "",
    mode: data.mode === "mini" || data.mode === "scene" ? data.mode : "friend",
    side: data.side === "right" || data.side === "left" ? data.side : "center",
    size: Number.isFinite(data.size)
      ? Math.min(130, Math.max(65, Math.round(data.size!)))
      : 100,
    round: data.round === true,
    motion: data.motion !== false,
    roam: data.roam !== false,
  };
}
export function selectMascot(
  p: Companion,
  avatar: Companion["avatar"],
): Companion {
  const renamed = p.name && !mascots.some((m) => m.name === p.name);
  return {
    ...p,
    avatar,
    name: avatar === "custom" || renamed ? p.name : character(avatar).name,
  };
}
export function greeting(time: number, nickname: string) {
  const hour = new Date(time).getHours();
  const part =
    hour < 5 || hour >= 18 ? "Boa noite" : hour < 12 ? "Bom dia" : "Boa tarde";
  return part + (nickname ? ", " + nickname : "") + "!";
}
export function raining(forecast: Forecast | undefined, time: number) {
  return !!forecast && recent(forecast, time) && wet(forecast.code);
}

export type ChatTurn = { role: "user" | "assistant"; content: string };
// Limit both the visible conversation and the context of the next request.
// No inputs from the active page or from the user's other apps.
export function localContext(turns: ChatTurn[], question: string): ChatTurn[] {
  const content = question.trim();
  if (!content || content.length > 1600)
    throw Error("Escreva uma pergunta de até 1.600 caracteres.");
  const history: ChatTurn[] = [];
  let length = content.length;
  for (let i = turns.length - 2; i >= 0 && history.length < 6; i -= 2) {
    const user = turns[i],
      answer = turns[i + 1];
    if (user.role !== "user" || answer.role !== "assistant") break;
    length += user.content.length + answer.content.length;
    if (length > 6000) break;
    history.unshift(
      { role: "user", content: user.content },
      { role: "assistant", content: answer.content },
    );
  }
  return [...history, { role: "user", content }];
}
