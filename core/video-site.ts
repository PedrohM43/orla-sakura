export const youtubeHosts = ["www.youtube.com", "youtube.com", "m.youtube.com"];

// Limit the extra media handling to the watch page in the current document.
// No search, history or account data is needed to identify the item.
export function youtubePage(url: URL) {
  return (
    url.protocol === "https:" &&
    !url.port &&
    !url.username &&
    !url.password &&
    youtubeHosts.includes(url.hostname)
  );
}

export function youtubeItem(url: URL) {
  if (!youtubePage(url)) return;
  const id =
    url.pathname === "/watch"
      ? url.searchParams.get("v")
      : /^\/(?:shorts|live)\/([a-zA-Z0-9_-]{11})\/?$/.exec(url.pathname)?.[1];
  if (id && /^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
}

export const feedEvent = "orla-video-buffer-v1";
export const partLimit = 16 * 1024 * 1024;
export const idleLimit = 16 * 1024 * 1024;
export const saveLimit = 384 * 1024 * 1024;
export const partType = /^(?:audio|video)\/(?:webm|mp4)$/;
export const missingStart =
  "O início deste vídeo não está mais disponível na aba. Recarregue para baixar desde o começo.";
export const missingPart =
  "Faltou um trecho de vídeo ou de áudio. Recarregue para baixar sem avançar.";

export function mediaInit(bytes: Uint8Array) {
  if (
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  )
    return "webm";
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  )
    return "mp4";
}

// Refuse anything other than clear media. Look only at initialization
// metadata. Never read keys, request licenses or process encrypted samples.
export function clearInit(bytes: Uint8Array, mime: string) {
  const format = mediaInit(bytes);
  if (!format || !mime.endsWith("/" + format)) return false;
  const text = new TextDecoder("latin1").decode(bytes.subarray(0, 1024 * 1024));
  if (format === "mp4") {
    const end = text.indexOf("mdat");
    const header = end < 0 ? text : text.slice(0, end);
    return (
      header.includes("moov") &&
      !/(?:pssh|sinf|encv|enca|tenc|senc)/.test(header)
    );
  }
  // WebM ContentEncodings / ContentEncryption occur before the first Cluster.
  const header = text.split("\x1fC\xb6u", 1)[0];
  if (!header.includes("\x16T\xaek")) return false;
  for (let i = 0; i < header.length - 1; i++) {
    const id = bytes[i] * 256 + bytes[i + 1];
    if (id === 0x6d80 || id === 0x5035 || id === 0x47e1) return false;
  }
  return true;
}

export type VideoJoin = (
  picture: Blob,
  sound: Blob | undefined,
  duration: number,
  signal: AbortSignal,
  progress: (position: number) => void,
) => Promise<Blob>;
export type MediaScope = typeof globalThis & { __orlaJoinVideo?: VideoJoin };

export function watchVideo(v: HTMLVideoElement) {
  const player = v.closest(
    "#movie_player, #shorts-player, .html5-video-player",
  );
  return (
    !!player &&
    !player.matches(".ad-showing,.ad-interrupting") &&
    !player.closest("ytd-video-preview, ytd-thumbnail, [is-ad]") &&
    !v.mediaKeys &&
    !v.srcObject
  );
}
