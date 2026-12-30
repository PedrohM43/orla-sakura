import {
  clearInit,
  feedEvent,
  idleLimit,
  mediaInit,
  partLimit,
  partType,
  saveLimit,
  watchVideo,
  youtubeItem,
  youtubePage,
  missingStart as reload,
  type MediaScope,
} from "./video-site";
import { restrictedVideo } from "./video-file";
import { mediaHost } from "./video-provider";

// Sites can clear their resource timing buffer before a right click. Keep
// only the latest media address per stream in this isolated document. Do
// not read bodies, headers, credentials or any other network resource.
const recent = new Map<string, string>();
let currentItem: string | undefined;
export function loadedMedia(id: string, mediaId: string, src: string) {
  if (!id || id !== youtubeItem(new URL(location.href)) || !mediaId) return;
  const video = Array.from(document.querySelectorAll("video")).find(
    (v) => (v.currentSrc || v.src) === src,
  );
  if (!video || !watchVideo(video) || video.duration === Infinity) return;
  if (currentItem === id && recent.has(mediaId)) return recent.get(mediaId);
  for (const e of performance.getEntriesByType("resource").reverse()) {
    if (!e.name.includes(".googlevideo.com/videoplayback?")) continue;
    const url = mediaHost(e.name);
    if (url?.searchParams.get("id") === mediaId) return url.href;
  }
}
function observeAddresses() {
  const reset = () => {
    const id = youtubeItem(new URL(location.href));
    if (id !== currentItem) {
      recent.clear();
      currentItem = id;
    }
    return id;
  };
  const observer = new PerformanceObserver((list) => {
    if (!reset()) return;
    for (const e of list.getEntries()) {
      if (!e.name.includes(".googlevideo.com/videoplayback?")) continue;
      const url = mediaHost(e.name);
      if (!url) continue;
      const key = url.searchParams.get("id")!;
      recent.delete(key);
      recent.set(key, url.href);
      if (recent.size > 4) recent.delete(recent.keys().next().value!);
    }
  });
  observer.observe({ type: "resource", buffered: true });
  document.addEventListener("yt-navigate-finish", reset);
  window.addEventListener("pagehide", () => {
    observer.disconnect();
    recent.clear();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) observer.observe({ type: "resource", buffered: true });
  });
}

const quality =
  "A qualidade ou a faixa de áudio mudou. Escolha uma qualidade fixa e reinicie o vídeo.";
const idle =
  "O YouTube parou de carregar as partes. Retome a reprodução e tente novamente.";
const changed = "O vídeo mudou. O download foi interrompido.";
const unavailable =
  "O YouTube não disponibilizou as duas faixas para este vídeo.";
const tooLarge =
  "Este vídeo ultrapassa o limite de 384 MiB para juntar faixas nesta prévia.";
const paused =
  "Aguardando o YouTube · Retome o vídeo para carregar mais partes";
type Track = { mime: string; pieces: Blob[] };
type Cache = {
  video: WeakRef<HTMLVideoElement>;
  id: string;
  src: string;
  picture?: Track;
  sound?: Track;
  bytes: number;
  count: number;
  active: boolean;
  error?: string;
  pending: Promise<void>;
};

let current: Cache | undefined;
function release(c: Cache, message: string) {
  c.error ??= message;
  c.picture = c.sound = undefined;
  c.bytes = 0;
}
function forget(message = changed) {
  if (current) release(current, message);
  current = undefined;
}

async function append(c: Cache, part: Blob) {
  if (c.error || c !== current) return;
  const key = part.type.startsWith("video/") ? "picture" : "sound";
  const blob = part.slice(0, c[key] ? 12 : 1048576);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (c.error || c !== current) return;
  if (!c[key]) {
    if (!mediaInit(bytes)) return release(c, reload);
    if (!clearInit(bytes, part.type)) return release(c, restrictedVideo);
    c[key] = { mime: part.type, pieces: [part] };
    return;
  }
  const track = c[key];
  if (track.mime !== part.type) return release(c, quality);
  if (mediaInit(bytes)) {
    // A player may repeat a small, byte-identical initialization header
    // after a stall. A change of codec/resolution is a different track.
    const first = track.pieces[0];
    if (part.size <= 1024 * 1024 && part.size === first.size) {
      const [a, b] = await Promise.all([
        first.arrayBuffer(),
        part.arrayBuffer(),
      ]);
      const original = new Uint8Array(a);
      const repeat = new Uint8Array(b);
      if (!clearInit(repeat, part.type)) return release(c, restrictedVideo);
      if (
        original.every((v, i) => v === repeat[i]) &&
        !new TextDecoder("latin1").decode(original).match(/mdat|\x1fC\xb6u/)
      ) {
        c.bytes -= part.size;
        return;
      }
    }
    return release(c, quality);
  }
  track.pieces.push(part);
}

function accept(e: Event) {
  const video = e.target,
    part = e instanceof CustomEvent && e.detail;
  if (
    !(video instanceof HTMLVideoElement) ||
    !video.isConnected ||
    !watchVideo(video) ||
    !(part instanceof Blob) ||
    !partType.test(part.type) ||
    !part.size ||
    part.size > partLimit
  )
    return;
  const id = youtubeItem(new URL(location.href));
  const src = video.currentSrc || video.src;
  if (!id || !src.startsWith("blob:" + location.origin + "/")) return;
  if (
    !current ||
    current.src !== src ||
    current.id !== id ||
    current.video.deref() !== video
  ) {
    if (current?.active && current.video.deref() !== video) return;
    forget();
    current = {
      video: new WeakRef(video),
      id,
      src,
      bytes: 0,
      count: 0,
      active: false,
      pending: Promise.resolve(),
    };
  }
  const c = current;
  if (c.error) return;
  c.bytes += part.size;
  if (c.bytes > (c.active ? saveLimit : idleLimit) || ++c.count > 8192)
    return release(c, c.active ? tooLarge : reload);
  // Isolated world: untrusted page events can never start a download,
  // select a file name or run a script. Only retain immutable media blobs.
  e.preventDefault();
  c.pending = c.pending
    .then(() => append(c, part))
    .catch(() => release(c, unavailable));
}

export function watchVideoParts(resume: (v: HTMLVideoElement) => void) {
  if (window !== top || !youtubePage(new URL(location.href))) return;
  observeAddresses();
  document.addEventListener(feedEvent, accept, true);
  window.addEventListener("pagehide", () => forget());
  document.addEventListener("yt-navigate-finish", () => {
    if (current && youtubeItem(new URL(location.href)) !== current.id) forget();
  });
  for (const name of ["emptied", "encrypted", "error"]) {
    document.addEventListener(
      name,
      (e) => {
        if (e.isTrusted && current && e.target === current.video.deref())
          forget(name === "encrypted" ? restrictedVideo : changed);
      },
      true,
    );
  }
  void chrome.runtime
    .sendMessage({ cmd: "orla-video-observe" })
    .then(async (response) => {
      const id = response?.retry;
      if (
        typeof id !== "string" ||
        !id ||
        performance.getEntriesByType("navigation").length !== 1 ||
        (
          performance.getEntriesByType(
            "navigation",
          )[0] as PerformanceNavigationTiming
        ).type !== "reload"
      )
        return;
      const until = performance.now() + 24000;
      while (
        performance.now() < until &&
        id === youtubeItem(new URL(location.href))
      ) {
        const video = current?.video.deref();
        if (
          video &&
          current &&
          current.id === id &&
          !document.hidden &&
          video.readyState >= 1 &&
          watchVideo(video)
        ) {
          if (
            !current.active &&
            !current.error &&
            Number.isFinite(video.duration)
          )
            resume(video);
          return;
        }
        await pause(120);
      }
    })
    .catch(() => {});
}

export function handlesParts(video: HTMLVideoElement, src: string) {
  return (
    window === top &&
    !!youtubeItem(new URL(location.href)) &&
    src.startsWith("blob:" + location.origin + "/") &&
    !!video.closest("#movie_player,#shorts-player,.html5-video-player")
  );
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export async function joinParts(
  video: HTMLVideoElement,
  src: string,
  signal: AbortSignal,
  verify: () => void,
  report: (percent: number, caption: string) => void,
) {
  const id = youtubeItem(new URL(location.href));
  if (
    video.duration === Infinity ||
    document
      .querySelector(
        "#movie_player .ytp-live-badge:not([disabled]):not([aria-disabled=true]):not([hidden])",
      )
      ?.getAttribute("aria-pressed") === "true"
  )
    throw Error(
      "A transmissão ainda está ao vivo. Aguarde a publicação do vídeo completo.",
    );
  if (!watchVideo(video))
    throw Error("Aguarde o vídeo principal começar e tente novamente.");
  if (
    !id ||
    !current ||
    current.id !== id ||
    current.src !== src ||
    current.video.deref() !== video
  )
    throw Error(reload);
  const c = current;
  const valid = () => {
    signal.throwIfAborted();
    verify();
    if (c.error) throw Error(c.error);
    if (
      current !== c ||
      youtubeItem(new URL(location.href)) !== id ||
      !watchVideo(video)
    )
      throw Error(changed);
  };
  valid();
  c.active = true;
  let size = -1,
    since = performance.now();
  try {
    for (;;) {
      await c.pending;
      valid();
      const span = video.buffered;
      const duration = video.duration;
      if (duration === Infinity) throw Error("O vídeo ainda está ao vivo.");
      const end = span.length ? span.end(span.length - 1) : 0;
      if (size !== c.bytes) {
        size = c.bytes;
        since = performance.now();
      }
      if (performance.now() - since > 45000) throw Error(idle);
      for (let i = 1; i < span.length; i++) {
        if (span.start(i) - span.end(i - 1) > 0.5) throw Error(reload);
      }
      if (
        duration > 0 &&
        end >= duration - Math.min(0.15, duration * 0.03) &&
        c.picture
      ) {
        if (!c.sound && c.picture.pieces.length < 2) throw Error(unavailable);
        report(0, "Juntando vídeo e áudio");
        const scope = globalThis as MediaScope;
        if (!scope.__orlaJoinVideo)
          await chrome.runtime.sendMessage({ cmd: "orla-video-mux" });
        if (!scope.__orlaJoinVideo)
          throw Error(
            "Não foi possível carregar o componente de vídeo do Orla.",
          );
        await c.pending;
        valid();
        const track = (t: Track) => new Blob(t.pieces, { type: t.mime });
        const result = await scope.__orlaJoinVideo(
          track(c.picture),
          c.sound ? track(c.sound) : undefined,
          duration,
          signal,
          (t) => {
            valid();
            report(Math.floor((t * 100) / duration), "Juntando vídeo e áudio");
          },
        );
        valid();
        return result;
      }
      report(
        duration > 0 ? Math.min(99, Math.floor((100 * end) / duration)) : 0,
        video.paused && performance.now() - since > 3500
          ? paused
          : "Carregando vídeo e áudio",
      );
      await pause(280);
    }
  } finally {
    c.active = false;
    if (c.bytes > idleLimit) release(c, reload);
  }
}
