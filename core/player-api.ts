export type Corner = "tl" | "tr" | "bl" | "br";
export const playerKey = (owner: number) => "player:" + owner;
export const corners: readonly Corner[] = ["tl", "tr", "bl", "br"];
export const playerDefaults = { minimal: true, tabs: false, chapters: false };
export const momentLimit = 20;
export type PlayerPrefs = typeof playerDefaults;
export type PlayerInfo = PlayerPrefs & {
  id: string;
  floating: boolean;
  large: boolean;
  corner: Corner;
  sourceHere: boolean;
  sourceTitle?: string;
  moments?: number[];
  momentNames?: Record<number, string>;
  pages?: { id: number; title: string; active: boolean; source: boolean }[];
};
export type Chapter = { at: number; label: string };
export type MediaRequest =
  | { op: "next"; width: number; chapters: boolean }
  | { op: "toggle" | "mute" | "download" }
  | { op: "seek" | "volume" | "rate"; value: number };
export type MediaPacket = {
  kind: "frame";
  time: number;
  start: number;
  end: number;
  paused: boolean;
  muted: boolean;
  volume: number;
  rate: number;
  live: boolean;
  picture?: string;
  chapters?: Chapter[];
};
export type PlayerAction =
  | { kind: "mark" | "unmark"; at: number }
  | { kind: "nameMoment"; at: number; label: string }
  | { kind: "close" | "return" | "split" | "float" | "size" }
  | { kind: "corner"; corner: Corner }
  | { kind: "preference"; key: keyof PlayerPrefs; value: boolean }
  | { kind: "tab"; tab: number };
export const receiverName = "orla:watch:";
export const sourceName = "orla:media:";
export const chooseVideo =
  "Clique com o botão direito em um vídeo e escolha “Enviar para o Orla Player”.";
export const unavailableVideo =
  "Este vídeo não permite reprodução no painel. Você pode usar Dividir páginas com a aba original.";
export const bounded = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));
export function playerPreferences(p?: Partial<PlayerPrefs>): PlayerPrefs {
  return {
    minimal: p?.minimal !== false,
    tabs: p?.tabs === true,
    chapters: p?.chapters === true,
  };
}
export function stamp(seconds: number) {
  const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60;
  return (
    (h ? h + ":" + String(m).padStart(2, "0") : String(m)) +
    ":" +
    String(s % 60).padStart(2, "0")
  );
}
export function frameSize(width: number, height: number, wanted: number) {
  if (
    !(width > 0 && height > 0) ||
    ![width, height, wanted].every(Number.isFinite)
  )
    return;
  // Keep the transport bounded even for portrait video and high-DPI displays.
  const scale = Math.min(1, bounded(wanted, 160, 960) / width, 600 / height);
  return {
    w: Math.max(1, Math.round(scale * width)),
    h: Math.max(1, Math.round(scale * height)),
  };
}
export async function commandPlayer(id: string, action: PlayerAction) {
  const result = await chrome.runtime.sendMessage({
    cmd: "orla-player",
    id,
    action,
  });
  if (!result?.ok)
    throw Error(result?.error || "A sessão deste vídeo terminou.");
}
