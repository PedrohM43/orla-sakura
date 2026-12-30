import {
  downloadFailed,
  downloadStarted,
  fileFormat,
  hiddenControl,
  isDASH,
  isPlaylist,
  mediaFormat,
  mediaURL,
  mimeType,
  noVideoFile,
  restrictedVideo,
  videoFilename,
} from "./video-file";
import { isHLS, preparePlaylist, manifestHeights } from "./video-hls";
import { handlesParts, joinParts } from "./video-parts";
import { watchVideo, youtubeItem, type MediaScope } from "./video-site";
import {
  liveStream,
  unavailableStream,
  type Resolution,
} from "./video-provider";
import {
  inBackground,
  phaseLabel,
  videoOfflineError,
  type VideoJob,
} from "./video-job-api";

const protectedMedia = new WeakSet<HTMLVideoElement>();
const saving = new WeakSet<HTMLVideoElement>();

export function protectedVideo(video: HTMLVideoElement) {
  return protectedMedia.has(video) || !!video.mediaKeys;
}

export function watchProtectedMedia() {
  // An encrypted event can arrive before an EME session has mediaKeys.
  for (const type of ["encrypted", "emptied"]) {
    window.addEventListener(
      type,
      (e) => {
        if (!e.isTrusted || !(e.target instanceof HTMLVideoElement)) return;
        if (type === "encrypted") protectedMedia.add(e.target);
        else protectedMedia.delete(e.target);
      },
      true,
    );
  }
}

export function videoSource(video: HTMLVideoElement) {
  if (video.currentSrc) return video.currentSrc;
  if (video.getAttribute("src")?.trim()) return video.src;
  return (
    Array.from(video.querySelectorAll<HTMLSourceElement>("source[src]")).find(
      (s) =>
        s.getAttribute("src")?.trim() &&
        (!s.media || matchMedia(s.media).matches) &&
        (!s.type ||
          video.canPlayType(s.type) ||
          mimeType(s.type).endsWith("mpegurl") ||
          mimeType(s.type) === "application/dash+xml"),
    )?.src ?? ""
  );
}

function checkVideo(video: HTMLVideoElement, src: string) {
  if (!video.isConnected || videoSource(video) !== src)
    throw Error("O vídeo mudou. Clique com o botão direito nele novamente.");
  if (protectedVideo(video)) throw Error(restrictedVideo);
  if (
    !handlesParts(video, src) &&
    video
      .getAttribute("controlslist")
      ?.toLowerCase()
      .split(/\s+/)
      .includes("nodownload")
  )
    throw Error(hiddenControl);
  if (video.srcObject)
    throw Error("Uma transmissão em tempo real não tem arquivo para baixar.");
  if (!src) throw Error("Inicie o vídeo e tente novamente.");
}

function titleFor(video: HTMLVideoElement, url?: URL) {
  if (handlesParts(video, videoSource(video))) {
    const page = document.title
      .replace(/^\(\d+\)\s*/, "")
      .replace(/\s*-\s*YouTube\s*$/i, "")
      .trim();
    if (page && page !== "YouTube" && !page.includes("://"))
      return page.slice(0, 256);
  }
  let name = video.title.trim() || video.getAttribute("aria-label")?.trim();
  if (!name && url && fileFormat(url)) {
    try {
      const leaf = decodeURIComponent(url.pathname.split("/").pop() || "");
      if (leaf.length <= 90 && !/[=?#&]|[a-z0-9_-]{32}/i.test(leaf))
        name = leaf;
    } catch {}
  }
  return (
    name ||
    (!document.title.includes("://") && document.title) ||
    "Vídeo do Orla"
  ).slice(0, 256);
}

function downloadLocal(src: string, title: string, format: string) {
  const a = document.createElement("a");
  a.download = videoFilename(title, format);
  a.href = src;
  a.rel = "noopener";
  a.click();
}

async function localFormat(src: string) {
  if (src.startsWith("data:"))
    return mediaFormat(src.slice(5, 128).split(",", 1)[0]);
  if (new URL(src).origin !== location.origin) return;
  // A real Blob URL resolves to a file. MediaSource also uses blob: URLs
  // but has no file to fetch. Never save the string or capture the screen.
  try {
    const response = await fetch(src, { headers: { Range: "bytes=0-31" } });
    if (!response.ok) return;
    const type = mediaFormat(response.headers.get("Content-Type") ?? "");
    const data = await response.body?.getReader().read();
    if (!data?.value?.length) return;
    const header = String.fromCharCode(...data.value.subarray(0, 32));
    if (header.startsWith("\x1aE\xdf\xa3"))
      return type === "mkv" ? type : "webm";
    if (header.startsWith("OggS")) return "ogv";
    if (header.slice(4, 8) === "ftyp") return type || "mp4";
    return type;
  } catch {
    return;
  }
}

type Progress = (
  cancel: () => void,
  background?: boolean,
) => {
  update: (done: number, total: number, label?: string) => void;
  close: () => void;
};
async function streamRequest(
  video: HTMLVideoElement,
  src: string,
  options: boolean,
  height?: number,
) {
  checkVideo(video, src);
  if (!watchVideo(video))
    throw Error("Aguarde o vídeo principal começar e tente novamente.");
  if (
    video.duration === Infinity ||
    document.querySelector(
      "#movie_player .ytp-live-badge:not([disabled]):not([aria-disabled=true]):not([hidden])[aria-pressed=true]",
    )
  )
    throw Error(liveStream);
  const id = youtubeItem(new URL(location.href));
  if (!id || !Number.isFinite(video.duration) || !video.videoWidth)
    throw Error("Aguarde o início do vídeo e tente novamente.");
  const reply = await chrome.runtime
    .sendMessage({
      cmd: options ? "orla-video-options" : "orla-video-background",
      id,
      src,
      title: titleFor(video),
      height,
      playing: Math.min(video.videoWidth, video.videoHeight),
    })
    .catch(() => undefined);
  if (!reply?.ok) throw Error(reply?.error || videoOfflineError);
  return reply as { job?: VideoJob; options?: Resolution[]; legacy?: boolean };
}
function declaredList(video: HTMLVideoElement, src: string) {
  const sources = Array.from(
    video.querySelectorAll<HTMLSourceElement>("source[src]"),
  ).filter((s) => !s.media || matchMedia(s.media).matches);
  const candidates = src.startsWith("blob:")
    ? sources.map((s) => ({ src: s.src, type: s.type }))
    : [
        {
          src,
          type:
            sources.find((s) => s.src === src)?.type ??
            video.getAttribute("type") ??
            "",
        },
      ];
  for (const c of candidates) {
    const url = mediaURL(c.src);
    if (url && (isHLS(url, c.type) || isDASH(url, c.type)))
      return { url, type: c.type };
  }
}
export function canSelectQuality(video: HTMLVideoElement, src: string) {
  if (protectedVideo(video) || video.srcObject || video.duration === Infinity)
    return false;
  if (handlesParts(video, src))
    return watchVideo(video) && Number.isFinite(video.duration);
  return (
    !/\bnodownload\b/i.test(video.getAttribute("controlslist") ?? "") &&
    !!declaredList(video, src)
  );
}
export async function availableQualities(
  video: HTMLVideoElement,
  src: string,
  signal: AbortSignal,
) {
  checkVideo(video, src);
  if (handlesParts(video, src)) {
    const { options } = await streamRequest(video, src, true);
    if (!options?.length) throw Error(unavailableStream);
    return options;
  }
  const source = declaredList(video, src);
  if (!source) throw Error(noVideoFile);
  const heights = await manifestHeights(source.url, source.type, signal);
  checkVideo(video, src);
  if (!heights.length)
    throw Error(
      "Este vídeo oferece apenas a qualidade padrão. Use Baixar vídeo.",
    );
  return heights.map((height): Resolution => ({ height }));
}
async function followJob(
  job: VideoJob,
  video: HTMLVideoElement,
  src: string,
  progress: Progress,
) {
  const id = youtubeItem(new URL(location.href));
  const poll = (op: "get" | "cancel") =>
    chrome.runtime
      .sendMessage({
        cmd: "orla-video-jobs",
        op,
        key: job.key,
      })
      .catch(() => undefined);
  const display = progress(() => {
    void poll("cancel");
  }, true);
  try {
    let current = job;
    while (
      video.isConnected &&
      src === videoSource(video) &&
      id === youtubeItem(new URL(location.href))
    ) {
      if (current.phase === "done")
        return "Download concluído. Abra com Ctrl+J.";
      if (current.phase === "failed")
        throw Error(current.error || downloadFailed);
      if (current.phase === "canceled") return "Download cancelado.";
      display.update(
        current.percent,
        100,
        phaseLabel[current.phase] + " · " + inBackground,
      );
      await new Promise((resolve) => setTimeout(resolve, 500));
      const state = await poll("get");
      if (!state?.job) break;
      current = state.job;
    }
    return "Confira o arquivo no painel de Downloads do Orla.";
  } finally {
    display.close();
  }
}
async function saveParts(
  video: HTMLVideoElement,
  src: string,
  url: URL | undefined,
  progress: Progress,
  type = "",
  height?: number,
) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  window.addEventListener("pagehide", cancel, { once: true });
  let display: ReturnType<Progress> | undefined;
  try {
    const update = (done: number, total: number, label?: string) => {
      checkVideo(video, src);
      display ??= progress(cancel);
      display.update(done, total, label);
    };
    const fromList = async (url: URL) => {
      const result = await preparePlaylist(
        url,
        type,
        controller.signal,
        update,
        height,
      );
      if (!result.voice) return result;
      const scope = globalThis as MediaScope;
      if (!scope.__orlaJoinVideo)
        await chrome.runtime.sendMessage({ cmd: "orla-playlist-mux" });
      if (!scope.__orlaJoinVideo || !result.duration)
        throw Error(downloadFailed);
      const duration = result.duration;
      const blob = await scope.__orlaJoinVideo(
        result.blob,
        result.voice,
        duration,
        controller.signal,
        (t) => update(t, duration, "Juntando vídeo e áudio"),
      );
      return { blob, format: mediaFormat(blob.type)! };
    };
    const result = url
      ? await fromList(url)
      : await joinParts(
          video,
          src,
          controller.signal,
          () => checkVideo(video, src),
          (percent, label) => update(percent, 100, label),
        ).then((blob) => ({ blob, format: mediaFormat(blob.type)! }));
    checkVideo(video, src);
    controller.signal.throwIfAborted();
    const file = URL.createObjectURL(result.blob);
    try {
      downloadLocal(file, titleFor(video), result.format);
    } finally {
      setTimeout(() => URL.revokeObjectURL(file), 60000);
    }
    return downloadStarted;
  } catch (err) {
    if (controller.signal.aborted) return "Download cancelado.";
    if (err instanceof TypeError || err instanceof DOMException)
      throw Error(downloadFailed);
    throw err;
  } finally {
    display?.close();
    window.removeEventListener("pagehide", cancel);
  }
}

export async function saveVideo(
  video: HTMLVideoElement,
  progress: Progress,
  src = videoSource(video),
  height?: number,
) {
  checkVideo(video, src);
  if (saving.has(video))
    throw Error("O download deste vídeo já está começando.");
  saving.add(video);
  try {
    let selected = src;
    if (handlesParts(video, src)) {
      const { job, legacy } = await streamRequest(video, src, false, height);
      if (job) return await followJob(job, video, src, progress);
      if (!legacy || height !== undefined) throw Error(unavailableStream);
      checkVideo(video, src);
      return await saveParts(video, src, undefined, progress);
    }
    const list = declaredList(video, src);
    if (list && (!src.startsWith("blob:") || height !== undefined))
      return await saveParts(video, src, list.url, progress, list.type, height);
    if (height !== undefined) throw Error(noVideoFile);
    if (src.startsWith("blob:") || src.startsWith("data:")) {
      // A player can also declare a regular fallback on this very element.
      // Never search the rest of the page or observe background traffic.
      const alternatives = Array.from(
        video.querySelectorAll<HTMLSourceElement>("source[src]"),
      )
        .filter((s) => !s.media || matchMedia(s.media).matches)
        .map((s) => ({ url: mediaURL(s.src), type: s.type }))
        .filter((s) => s.url);
      const format = await localFormat(src);
      checkVideo(video, src);
      if (format && video.videoWidth) {
        downloadLocal(src, titleFor(video), format);
        return downloadStarted;
      }
      const alternative =
        alternatives.find((s) => fileFormat(s.url!) || mediaFormat(s.type)) ??
        list;
      if (!alternative?.url) throw Error(noVideoFile);
      selected = alternative.url.href;
    }
    const url = mediaURL(selected);
    const type = mimeType(
      Array.from(video.querySelectorAll<HTMLSourceElement>("source")).find(
        (s) => s.src === selected,
      )?.type ??
        video.getAttribute("type") ??
        "",
    );
    if (!url) throw Error(noVideoFile);
    if (isHLS(url, type) || isDASH(url, type))
      return await saveParts(video, src, url, progress, type);
    if (isPlaylist(url, type)) throw Error(noVideoFile);
    if (!video.videoWidth && !fileFormat(url) && !mediaFormat(type))
      throw Error("Inicie o vídeo e tente novamente.");
    const result = await chrome.runtime
      .sendMessage({
        cmd: "orla-video-download",
        url: url.href,
        title: titleFor(video, url),
        type,
      })
      .catch(() => undefined);
    if (!result?.ok) throw Error(result?.error || downloadFailed);
    return downloadStarted;
  } finally {
    saving.delete(video);
  }
}

export const downloadMessage = (e: unknown) =>
  e instanceof Error && e.message ? e.message : downloadFailed;
