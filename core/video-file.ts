// The menu can only propose a plain file name. Never treat the last URL
// component or a server-supplied file name as a trusted extension or path.
const formats: Record<string, string> = {
  "video/mp4": "mp4",
  "video/x-m4v": "m4v",
  "video/webm": "webm",
  "video/ogg": "ogv",
  "video/quicktime": "mov",
  "video/x-matroska": "mkv",
  "video/mpeg": "mpeg",
  "video/mp2t": "ts",
  "video/x-msvideo": "avi",
  "video/3gpp": "3gp",
  "video/3gpp2": "3g2",
  "video/x-flv": "flv",
  "video/x-ms-wmv": "wmv",
  "video/av1": "av1",
};
const suffixes = new Set([...Object.values(formats), "mpg", "m2ts", "ogm"]);
export const noVideoFile =
  "O site não oferece um arquivo de vídeo para baixar. Veja se há uma opção de download no próprio site.";
export const restrictedVideo =
  "Este vídeo tem proteção de mídia. Use o download oferecido pelo serviço.";
export const hiddenControl =
  "O site desativou o controle de download. Verifique se ele oferece um arquivo para salvar.";
export const downloadVideoLabel = "Baixar vídeo";
export const downloadStarted =
  "Download solicitado. Acompanhe em Downloads (Ctrl+J).";
export const downloadFailed =
  "Não foi possível baixar o vídeo. Recarregue a página e tente novamente.";

export function mediaURL(value: unknown) {
  if (typeof value !== "string" || value.length > 32768) return;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) return;
    url.hash = "";
    return url;
  } catch {
    return;
  }
}

export function mimeType(type?: string) {
  return type?.split(";", 1)[0].trim().toLowerCase() ?? "";
}
// All children of a manifest, including intermediate BaseURL and audio
// tracks, are confined to the selected playlist's origin.
export function localLink(link: string, base: URL) {
  let target: URL | undefined;
  try {
    target = mediaURL(new URL(link, base).href);
  } catch {}
  if (!target || target.origin !== base.origin || !link.trim())
    throw Error(noVideoFile);
  return target.href;
}
export function isDASH(url: URL, type?: string) {
  return (
    /\.mpd$/i.test(url.pathname) || mimeType(type) === "application/dash+xml"
  );
}
export function mediaFormat(type?: string) {
  const mime = mimeType(type);
  return Object.hasOwn(formats, mime) ? formats[mime] : undefined;
}
export function fileFormat(url: URL) {
  const suffix = url.pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase();
  return suffix && suffixes.has(suffix) ? suffix : undefined;
}
export function isPlaylist(url: URL, type?: string) {
  return (
    /\.(?:m3u8?|mpd|ism|m4s|f4m)(?:$|\/)/i.test(url.pathname) ||
    /(?:mpegurl|dash\+xml|ms-sstr\+xml)/i.test(mimeType(type))
  );
}

export function responseFormat(mime: string, url: URL, hint?: string) {
  if (isPlaylist(url, mime)) return;
  const type = mimeType(mime);
  const known = mediaFormat(type);
  if (known) return known;
  if (
    ![
      "",
      "application/octet-stream",
      "binary/octet-stream",
      "application/mp4",
      "application/ogg",
    ].includes(type)
  )
    return;
  return fileFormat(url) ?? mediaFormat(hint);
}

export function videoFilename(title: string, format: string) {
  if (!suffixes.has(format)) throw Error(noVideoFile);
  const name = title
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[ .]+|[ .]+$/g, "")
    .replace(/\.[a-z0-9]{1,6}$/i, "")
    .replace(/\.+/g, " ")
    .trim();
  const base = Array.from(name).slice(0, 56).join("").trim();
  const safe =
    !base || /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i.test(base)
      ? "Vídeo do Orla"
      : base;
  return safe + "." + format;
}
