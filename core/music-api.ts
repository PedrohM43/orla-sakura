export const services = [
  {
    id: "spotify",
    name: "Spotify",
    url: "https://open.spotify.com/",
    color: "#38dd83",
  },
  {
    id: "deezer",
    name: "Deezer",
    url: "https://www.deezer.com/",
    color: "#bf8bff",
  },
  {
    id: "youtube",
    name: "YouTube Music",
    url: "https://music.youtube.com/",
    color: "#ff6577",
  },
  {
    id: "apple",
    name: "Apple Music",
    url: "https://music.apple.com/",
    color: "#ff7b9b",
  },
  {
    id: "soundcloud",
    name: "SoundCloud",
    url: "https://soundcloud.com/",
    color: "#ff994d",
  },
  {
    id: "amazon",
    name: "Amazon Music",
    url: "https://music.amazon.com/",
    color: "#6ce1ff",
  },
] as const;
export type MusicId = (typeof services)[number]["id"];
export type Service = (typeof services)[number];
export type MusicMode = "player" | "footer" | "hidden";
export type MusicState = {
  provider?: MusicId;
  tab?: number;
  returnTab?: number;
  mode: MusicMode;
  quick?: boolean;
};
export type MusicAction =
  | { type: "musicBrowse"; provider: MusicId; back: boolean }
  | { type: "musicMode"; mode: MusicMode | "dismiss" | "end" }
  | { type: "musicService"; provider: MusicId; use: "panel" | "tab" | "open" };
export type MusicCommand =
  | "status"
  | "toggle"
  | "previous"
  | "next"
  | "shuffle"
  | "repeat"
  | "like"
  | "volume"
  | "seek"
  | "queue"
  | "pause";
export type MusicTrack = {
  title: string;
  artist: string;
  duration?: string;
  cover?: string;
};
export type MusicData = MusicTrack & {
  album: string;
  cover?: string;
  time: number;
  length: number;
  volume: number;
  paused: boolean;
  available: boolean;
  supported: MusicCommand[];
  active: MusicCommand[];
  queue: MusicTrack[];
  status?: "unavailable" | "sign-in" | "unsupported" | "ended";
};
export const serviceById = (id?: string) => services.find((x) => x.id === id);
export const musicApp = (id: MusicId) => "music-" + id;
export const appService = (id?: string) =>
  services.find((x) => musicApp(x.id) === id);
export function matchesService(service: Service, address?: string) {
  if (!address) return false;
  try {
    const url = new URL(address);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (url.origin === new URL(service.url).origin ||
        (service.id === "amazon" && url.hostname === "music.amazon.com.br") ||
        (service.id === "deezer" && url.hostname === "deezer.com"))
    );
  } catch {
    return false;
  }
}
export function controlMusic(
  command: MusicCommand = "status",
  value = 0,
): Promise<MusicData | undefined> {
  return chrome.runtime
    .sendMessage({ cmd: "orla-music-control", command, value })
    .catch(() => undefined);
}
export const musicLabel = "Orla Music";
const covers: Record<MusicId, RegExp> = {
  spotify: /^i\.scdn\.co$/,
  deezer: /^cdn-images(-[1-4])?\.dzcdn\.net$/,
  youtube: /^(lh3\.googleusercontent\.com|i\.ytimg\.com)$/,
  soundcloud: /^i[1-4]\.sndcdn\.com$/,
  amazon: /^(m\.media-amazon\.com|images-na\.ssl-images-amazon\.com)$/,
  apple: /^is[1-6]-ssl\.mzstatic\.com$/,
};
export function safeCover(provider: MusicId, raw: unknown) {
  if (typeof raw !== "string" || !raw || raw.length > 1400) return;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.port ||
      url.username ||
      url.password ||
      !covers[provider].test(url.hostname)
    )
      return;
    return url.href;
  } catch {
    return;
  }
}
export function activeMusic(s: {
  drawer?: string | null;
  music?: MusicState;
  current?: { id: string };
}) {
  return (
    s.drawer === "music" || !!appService(s.current?.id) || !!s.music?.provider
  );
}
export const footerHeight = (w: number) => (w < 460 ? 96 : 68);
