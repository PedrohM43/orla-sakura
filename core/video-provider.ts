import type { FormatStream } from "googlevideo/shared-types";
import { restrictedVideo, videoFilename } from "./video-file";

export const queueLimit = 2 * 1024 ** 3;
export const unavailableStream =
  "O YouTube não disponibilizou o download em segundo plano para este vídeo.";
export const overQueueLimit =
  "O vídeo ultrapassa 2 GiB. Escolha uma qualidade menor.";
export const changedStream = "O vídeo mudou. Clique novamente na imagem.";
export const liveStream =
  "A transmissão ainda está ao vivo. Aguarde a publicação do vídeo completo.";

type Format = FormatStream & {
  width?: number;
  height?: number;
  audioTrack?: { audioIsDefault?: boolean };
};
type Metadata = {
  id: string;
  duration: number;
  version: string;
  declared: string;
  config: string;
  formats: Format[];
};
export type StreamJob = {
  id: string;
  duration: number;
  title: string;
  url: string;
  config: string;
  version: string;
  height: number;
  picture: Format;
  audio: Format;
};
export type Resolution = { height: number; bytes?: number };

// This function is serialized by chrome.scripting. It runs only in the
// selected YouTube document after a user action. All output is untrusted.
// Keep only the current item's declared formats and the matching resource
// the site has already loaded. Never collect headers, account or player state.
export function inspectPlayer(id: string, src: string) {
  const video = Array.from(document.querySelectorAll("video")).find(
    (v) => (v.currentSrc || v.src) === src,
  );
  const player = video?.closest<
    HTMLElement & { getPlayerResponse?: () => any }
  >("#movie_player,#shorts-player,.html5-video-player");
  if (
    !video ||
    !player ||
    player.matches(".ad-showing,.ad-interrupting") ||
    video.srcObject ||
    video.mediaKeys
  )
    return "changed";
  const page = window as Window & {
    ytInitialPlayerResponse?: any;
    ytcfg?: { get?: (key: string) => unknown };
  };
  const d = player.getPlayerResponse?.() ?? page.ytInitialPlayerResponse;
  if (!d?.streamingData) return null;
  if (d.videoDetails?.videoId !== id) return "changed";
  if (d.videoDetails?.isLive || video.duration === Infinity) return "live";
  const data = d.streamingData;
  if (
    d.playabilityStatus?.status !== "OK" ||
    data.licenseInfos?.length ||
    d.playabilityStatus?.drmFamilies?.length
  )
    return "protected";
  if (!data.serverAbrStreamingUrl || !Array.isArray(data.adaptiveFormats))
    return null;
  const declared = new URL(data.serverAbrStreamingUrl);
  const mediaId = declared.searchParams.get("id");
  if (!mediaId) return "missing";
  const formats = data.adaptiveFormats
    .slice(0, 128)
    .filter(
      (f: any) =>
        f &&
        !f.drmFamilies?.length &&
        !f.drmTrackType &&
        !f.signatureCipher &&
        !f.cipher &&
        !f.isDrc &&
        !f.isVb,
    )
    .map((f: any) => ({
      itag: f.itag,
      lastModified: f.lastModified,
      mimeType: f.mimeType,
      height: f.height,
      width: f.width,
      qualityLabel: f.qualityLabel,
      audioQuality: f.audioQuality,
      approxDurationMs: f.approxDurationMs,
      contentLength: f.contentLength,
      bitrate: f.bitrate,
      audioChannels: f.audioChannels,
      xtags: f.xtags,
      audioTrack: f.audioTrack
        ? { audioIsDefault: f.audioTrack.audioIsDefault === true }
        : undefined,
    }));
  return {
    id,
    duration: video.duration,
    declared: declared.href,
    config:
      d.playerConfig?.mediaCommonConfig?.mediaUstreamerRequestConfig
        ?.videoPlaybackUstreamerConfig,
    version: page.ytcfg?.get?.("INNERTUBE_CONTEXT_CLIENT_VERSION"),
    formats,
  } as Metadata;
}

export function mediaHost(address: unknown) {
  if (typeof address !== "string" || address.length > 32768) return;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return;
  }
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !/^[a-z0-9.-]+\.googlevideo\.com$/i.test(url.hostname) ||
    url.pathname !== "/videoplayback" ||
    url.searchParams.getAll("id").length !== 1 ||
    !url.searchParams.get("id")
  )
    return;
  return url;
}
function normalized(f: Format): Format | undefined {
  if (
    !f ||
    !Number.isSafeInteger(f.itag) ||
    f.itag < 1 ||
    f.itag > 100000 ||
    typeof f.mimeType !== "string" ||
    f.mimeType.length > 160 ||
    !/^(video|audio)\/(mp4|webm); codecs="[a-zA-Z0-9.-]+"$/.test(f.mimeType) ||
    typeof f.lastModified !== "string" ||
    !/^\d{1,22}$/.test(f.lastModified) ||
    !Number.isSafeInteger(f.bitrate) ||
    f.bitrate <= 0 ||
    typeof f.approxDurationMs !== "string" ||
    !/^\d{1,10}$/.test(f.approxDurationMs) ||
    (f.xtags != null && (typeof f.xtags !== "string" || f.xtags.length > 2048))
  )
    return;
  const common = {
    itag: f.itag,
    lastModified: f.lastModified,
    mimeType: f.mimeType,
    approxDurationMs: f.approxDurationMs,
    bitrate: f.bitrate,
    xtags: f.xtags,
    contentLength:
      typeof f.contentLength === "string" && /^\d{1,14}$/.test(f.contentLength)
        ? f.contentLength
        : undefined,
  };
  if (f.mimeType.startsWith("audio/")) {
    if (
      typeof f.audioQuality !== "string" ||
      !/^AUDIO_QUALITY_[A-Z]{1,16}$/.test(f.audioQuality)
    )
      return;
    return {
      ...common,
      audioQuality: f.audioQuality,
      audioTrack: f.audioTrack
        ? { audioIsDefault: f.audioTrack.audioIsDefault === true }
        : undefined,
    };
  }
  if (
    typeof f.qualityLabel !== "string" ||
    !/^\d{2,4}p(?:\d{1,3})?$/.test(f.qualityLabel) ||
    ![f.width, f.height].every(
      (n) => Number.isInteger(n) && n! > 0 && n! <= 16384,
    )
  )
    return;
  return {
    ...common,
    qualityLabel: f.qualityLabel,
    width: f.width,
    height: f.height,
  };
}

// Validate again in the isolated worker, including the origin of every
// media request. Never infer an endpoint from another video or an ad.
export function streamChoices(
  data: ReturnType<typeof inspectPlayer>,
  id: string,
  title: string,
  loaded: unknown,
) {
  if (!data) return [];
  if (data === "protected") throw Error(restrictedVideo);
  if (data === "changed") throw Error(changedStream);
  if (data === "live") throw Error(liveStream);
  if (data === "missing") throw Error(unavailableStream);
  const declared = mediaHost(data.declared);
  const url = mediaHost(loaded);
  if (
    !url ||
    !declared ||
    url.searchParams.get("id") !== declared.searchParams.get("id") ||
    data.id !== id ||
    !/^[a-zA-Z0-9_-]{11}$/.test(id) ||
    !Number.isFinite(data.duration) ||
    data.duration <= 0 ||
    data.duration > 86400 ||
    typeof data.version !== "string" ||
    !/^[\d.]{3,48}$/.test(data.version) ||
    typeof data.config !== "string" ||
    data.config.length > 256 * 1024 ||
    !/^[a-zA-Z0-9_+/-]+=*$/.test(data.config) ||
    !Array.isArray(data.formats) ||
    data.formats.length > 128
  )
    throw Error(unavailableStream);
  const formats = data.formats
    .map(normalized)
    .filter(
      (f): f is Format =>
        !!f && Math.abs(Number(f.approxDurationMs) / 1000 - data.duration) < 1,
    );
  const audio = formats
    .filter((f) => f.audioQuality)
    .sort(
      (a, b) =>
        Number(!!b.audioTrack?.audioIsDefault) -
          Number(!!a.audioTrack?.audioIsDefault) ||
        Number(b.mimeType!.startsWith("audio/mp4")) -
          Number(a.mimeType!.startsWith("audio/mp4")) ||
        b.bitrate - a.bitrate,
    )[0];
  if (!audio) throw Error(unavailableStream);
  const candidates = new Map<number, StreamJob>();
  const preference = (f: Format) =>
    Number(f.mimeType!.includes("avc1")) * 2 +
    Number(f.mimeType!.startsWith("video/mp4"));
  const pictures = formats
    .filter((f) => f.qualityLabel)
    .sort((a, b) => preference(b) - preference(a) || b.bitrate - a.bitrate);
  for (const picture of pictures) {
    const height = Number.parseInt(picture.qualityLabel!, 10);
    if (
      !height ||
      candidates.has(height) ||
      estimatedBytes(picture, audio) > queueLimit
    )
      continue;
    candidates.set(height, {
      id,
      duration: data.duration,
      title: videoFilename(title, "mp4").slice(0, -4),
      url: url.href,
      config: data.config,
      version: data.version,
      height,
      picture,
      audio,
    });
  }
  if (!candidates.size)
    throw Error(pictures.length ? overQueueLimit : unavailableStream);
  return [...candidates.values()].sort((a, b) => b.height - a.height);
}
export function estimatedBytes(picture: Format, audio: Format) {
  return [picture, audio].reduce(
    (n, f) =>
      n +
      (Number(f.contentLength) ||
        Math.ceil((f.bitrate * Number(f.approxDurationMs)) / 8000)),
    0,
  );
}
export function selectStream(
  choices: StreamJob[],
  requested?: number,
  playing?: number,
) {
  if (!choices.length) throw Error(unavailableStream);
  if (requested !== undefined) {
    const match = choices.find((item) => item.height === requested);
    if (!match) throw Error("A qualidade escolhida não está mais disponível.");
    return match;
  }
  return (
    choices.find((x) => x.height === playing) ??
    choices.find((x) => x.height <= Math.max(playing || 0, 720)) ??
    choices.at(-1)!
  );
}
