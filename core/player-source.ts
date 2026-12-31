import {
  bounded,
  frameSize,
  sourceName,
  unavailableVideo,
  type MediaPacket,
  type MediaRequest,
} from "./player-api";
import { chaptersFor } from "./player-chapters";
import { button, icon, node, surfaceRoot } from "./player-dom";
import { downloadVideoLabel } from "./video-file";
import { handlesParts, watchVideoParts, loadedMedia } from "./video-parts";
import { phaseLabel } from "./video-job-api";
import {
  missingPart,
  missingStart,
  watchVideo,
  youtubeItem,
} from "./video-site";
import {
  availableQualities,
  canSelectQuality,
  downloadMessage,
  protectedVideo,
  saveVideo,
  videoSource,
  watchProtectedMedia,
} from "./video-save";

declare const __ORLA_VIDEO_MENU_CSS__: string;
const menuSurface = (host: HTMLElement) =>
  surfaceRoot(host, __ORLA_VIDEO_MENU_CSS__);
const scope = globalThis as typeof globalThis & {
  __orlaVideo?: () => boolean;
  __orlaSceneAttach?: () => Promise<void>;
};
const mediaText = "Aguarde o vídeo começar e tente outra vez.";
const gone = "O vídeo original foi fechado ou substituído.";
type Video = HTMLVideoElement;
function progress(cancel: () => void) {
  const host = node("div");
  const card = node("div", "result preparing");
  const row = node("div", "job-row");
  const status = node("span", "job-state");
  const percent = node("span", "job-progress");
  const track = node("div", "job-track");
  const fill = node("div", "job-fill");
  const help = node("div", "job-help", "Mantenha a aba do vídeo aberta.");
  status.setAttribute("role", "status");
  track.setAttribute("role", "progressbar");
  track.setAttribute("aria-label", "Progresso do download");
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  const stop = button("close", "Cancelar download", cancel);
  track.append(fill);
  row.append(icon("download"), status, percent, stop);
  card.append(row, track, help);
  menuSurface(host).append(card);
  const attach = () => {
    const root = document.fullscreenElement;
    (root && !(root instanceof HTMLVideoElement)
      ? root
      : document.documentElement
    ).append(host);
  };
  attach();
  document.addEventListener("fullscreenchange", attach);
  return {
    update(done: number, total: number, label = "Preparando vídeo") {
      const fraction = Math.min(
        100,
        Math.max(0, Math.floor((done * 100) / total)),
      );
      const [state, hint] = label.split(" · ", 2);
      stop.hidden = state === phaseLabel.saving;
      stop.disabled = stop.hidden;
      if (status.textContent !== state) status.textContent = state;
      percent.textContent = fraction + "%";
      fill.style.width = fraction + "%";
      track.setAttribute("aria-valuenow", String(fraction));
      help.textContent = hint || "Mantenha a aba do vídeo aberta.";
    },
    close() {
      document.removeEventListener("fullscreenchange", attach);
      host.remove();
    },
  };
}
function nextId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
function inside(el: Element, x: number, y: number) {
  const b = el.getBoundingClientRect();
  return (
    b.width >= 48 &&
    b.height >= 32 &&
    x >= b.left &&
    x <= b.right &&
    y >= b.top &&
    y <= b.bottom
  );
}
function clickedVideo(e: MouseEvent) {
  const path = e.composedPath();
  const direct = path.find((el) => el instanceof HTMLVideoElement);
  if (direct instanceof HTMLVideoElement) return direct;
  const { clientX: x, clientY: y } = e;
  const target = path.find((el) => el instanceof Element);
  if (!(target instanceof Element) || target.closest("dialog,[role=dialog]"))
    return;
  // With autoplay off, YouTube moves the loaded video one full height
  // above the player. Match only the current item's own cover/play control.
  const cover = target.closest("#movie_player .ytp-cued-thumbnail-overlay");
  if (
    cover &&
    inside(cover, x, y) &&
    (target === cover ||
      target.matches(".ytp-cued-thumbnail-overlay-image") ||
      target.closest("button.ytp-large-play-button")) &&
    !target.closest("a[href], [contenteditable=true]") &&
    window === top &&
    youtubeItem(new URL(location.href))
  ) {
    const candidates = cover
      .closest("#movie_player")
      ?.querySelectorAll<HTMLVideoElement>("video.html5-main-video");
    if (candidates?.length === 1) {
      const v = candidates[0];
      if (
        v.paused &&
        v.readyState >= HTMLMediaElement.HAVE_METADATA &&
        watchVideo(v) &&
        handlesParts(v, videoSource(v))
      )
        return v;
    }
    return;
  }
  if (
    path.some(
      (el) =>
        el instanceof Element &&
        el.matches(
          "input, textarea, select, button, a[href], [contenteditable=true], [role=button], [role=slider]",
        ),
    )
  )
    return;
  // The click may be on a transparent player layer rather than the video.
  // Do not claim arbitrary overlays, dialogs or unrelated page controls.
  const stack = document.elementsFromPoint(x, y);
  const videos = stack.filter(
    (el): el is Video => el instanceof HTMLVideoElement,
  );
  let parent: Element | null = target;
  for (
    let level = 0;
    parent &&
    level < 6 &&
    parent !== document.body &&
    parent !== document.documentElement;
    level++, parent = parent.parentElement
  ) {
    const candidate =
      videos.find((v) => parent!.contains(v)) ||
      Array.from(parent.querySelectorAll("video")).find((v) => inside(v, x, y));
    if (!candidate || !inside(candidate, x, y)) continue;
    const rect = candidate.getBoundingClientRect(),
      group = parent.getBoundingClientRect();
    if (group.width > rect.width * 1.8 || group.height > rect.height * 1.9)
      continue;
    const style = getComputedStyle(candidate);
    if (style.visibility === "visible" && Number(style.opacity) > 0)
      return candidate;
  }
}

function makeSource(video: Video) {
  const id = nextId(),
    chapterReader = chaptersFor(video);
  const canvas = node("canvas");
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: true,
  });
  let closed = false,
    port: chrome.runtime.Port | undefined;
  let previous = -1,
    previousWidth = 0,
    lastChapters = -Infinity,
    dirty = true;
  function allowed() {
    if (closed || !video.isConnected) throw Error(gone);
    if (protectedVideo(video)) throw Error(unavailableVideo);
    // A live player such as Twitch can attach MSE from a dedicated worker
    // through srcObject. Keep MediaStream (camera, screen, calls) and unknown
    // providers out of the panel. The canvas still enforces origin checks.
    const provider = video.srcObject;
    if (provider === null) return;
    if (
      typeof MediaSourceHandle !== "undefined" &&
      provider instanceof MediaSourceHandle
    )
      return;
    if (typeof MediaSource !== "undefined" && provider instanceof MediaSource)
      return;
    throw Error(unavailableVideo);
  }
  function picture(width: number) {
    allowed();
    if (!ctx || video.readyState < 2) return;
    const size = frameSize(video.videoWidth, video.videoHeight, width);
    if (!size) return;
    if (canvas.width !== size.w) canvas.width = size.w;
    if (canvas.height !== size.h) canvas.height = size.h;
    try {
      ctx.drawImage(video, 0, 0, size.w, size.h);
      // Read a bounded frame from this element only. The browser's normal
      // cross-origin and encrypted media restrictions are never relaxed.
      const jpeg = canvas.toDataURL("image/jpeg", 0.84);
      if (jpeg.startsWith("data:image/jpeg;base64,") && jpeg.length < 1800000)
        return jpeg;
    } catch {}
    throw Error(unavailableVideo);
  }
  function preflight() {
    if (!picture(160)) throw Error(mediaText);
  }
  function times() {
    const finite = Number.isFinite(video.duration) && video.duration > 0;
    let start = 0,
      end = finite ? video.duration : 0;
    if (!finite && video.seekable.length) {
      const last = video.seekable.length - 1;
      start = video.seekable.start(last);
      end = video.seekable.end(last);
    }
    return { start, end, live: !finite };
  }
  function packet(width: number, wantChapters: boolean) {
    allowed();
    const t = video.currentTime || 0,
      range = times();
    const result: MediaPacket = {
      kind: "frame",
      time: t,
      ...range,
      paused: video.paused || video.ended,
      rate: video.playbackRate,
      muted: video.muted,
      volume: video.volume,
    };
    if (dirty || t !== previous || previousWidth !== width) {
      result.picture = picture(width);
      if (result.picture) {
        previous = t;
        previousWidth = width;
        dirty = false;
      }
    }
    if (wantChapters && performance.now() - lastChapters > 3000) {
      lastChapters = performance.now();
      try {
        result.chapters = chapterReader.read();
      } catch {
        result.chapters = [];
      }
    } else if (!wantChapters && lastChapters !== -Infinity) {
      chapterReader.release();
      lastChapters = -Infinity;
    }
    return result;
  }
  function release(pause: boolean) {
    if (closed) return;
    closed = true;
    if (pause && video.isConnected) video.pause();
    chapterReader.release();
    canvas.width = canvas.height = 0;
    try {
      port?.disconnect();
    } catch {}
    port = undefined;
  }
  function bind(client: chrome.runtime.Port) {
    if (closed) {
      client.disconnect();
      return;
    }
    if (port)
      try {
        port.disconnect();
      } catch {}
    port = client;
    dirty = true;
    lastChapters = -Infinity;
    const send = (m: unknown) => {
      if (port === client && !closed)
        try {
          client.postMessage(m);
        } catch {}
    };
    client.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (client === port) {
        port = undefined;
        canvas.width = canvas.height = 0;
        dirty = true;
        chapterReader.release();
      }
    });
    client.onMessage.addListener((m: MediaRequest) => {
      if (port !== client || closed || !m) return;
      if (m.op === "download") {
        void saveVideo(video, (cancel, background) => {
          send({
            kind: "notice",
            message: background
              ? "Pode fechar a aba. Acompanhe no painel de Downloads."
              : "Preparando o vídeo. Para cancelar, volte à aba de origem.",
          });
          return progress(cancel);
        })
          .catch(downloadMessage)
          .then((message) => send({ kind: "notice", message }));
        return;
      }
      try {
        allowed();
        if (m.op === "next") {
          send(
            packet(
              Number.isFinite(m.width) ? m.width : 384,
              m.chapters === true,
            ),
          );
          return;
        }
        if (m.op === "toggle") {
          if (video.paused || video.ended) {
            if (video.ended) video.currentTime = times().start;
            void video.play().catch(() =>
              send({
                kind: "denied",
                message: "Retome o vídeo na aba de origem.",
              }),
            );
          } else video.pause();
        } else if (m.op === "mute") {
          if (video.volume === 0) {
            video.volume = 0.5;
            video.muted = false;
          } else video.muted = !video.muted;
        } else if ("value" in m && Number.isFinite(m.value)) {
          if (m.op === "seek") {
            const { start, end } = times();
            if (end > start) video.currentTime = bounded(m.value, start, end);
          } else if (m.op === "rate")
            video.playbackRate = bounded(m.value, 0.5, 2);
          else if (m.op === "volume") {
            video.volume = bounded(m.value, 0, 1);
            video.muted = video.volume === 0;
          }
        }
        dirty = true;
      } catch (error) {
        if (m.op === "next")
          send({
            kind: "failed",
            message:
              error instanceof Error && error.message === gone
                ? gone
                : unavailableVideo,
          });
        else
          send({
            kind: "denied",
            message: "O site não aceitou este controle.",
          });
      }
    });
    send({ kind: "ready" });
  }
  return { id, video, bind, release, preflight };
}

function listen() {
  scope.__orlaVideo = () => !!chrome.runtime?.id;
  watchProtectedMedia();
  watchVideoParts((video) => {
    void saveVideo(video, progress).catch(downloadMessage).then(notify);
  });
  let nativeTarget:
    { video: WeakRef<Video>; src: string; at: number } | undefined;
  let notification: HTMLElement | undefined;
  function notify(text: string) {
    notification?.remove();
    const host = node("div");
    const hint = node("div", "result", text);
    hint.setAttribute("role", "status");
    menuSurface(host).append(hint);
    (document.fullscreenElement || document.documentElement).append(host);
    notification = host;
    setTimeout(() => {
      host.remove();
      if (notification === host) notification = undefined;
    }, 3800);
  }
  let source: ReturnType<typeof makeSource> | undefined;
  let pending: ReturnType<typeof makeSource> | undefined;
  let clear = () => {};
  let startAt: [number, number] | undefined;
  chrome.runtime.onConnect.addListener((port) => {
    if (!port.name.startsWith(sourceName)) return;
    const item = [pending, source].find(
      (entry) => entry && sourceName + entry.id === port.name,
    );
    if (port.sender?.id !== chrome.runtime.id || !item) {
      port.disconnect();
      return;
    }
    item.bind(port);
  });
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (m?.cmd === "orla-video-resource" && !sender.tab) {
      reply(loadedMedia(m.id, m.mediaId, m.src) ?? null);
      return;
    }
    if (m?.cmd === "orla-video-native-download" && !sender.tab) {
      const item = nativeTarget;
      nativeTarget = undefined;
      const video = item?.video.deref();
      if (video && item && performance.now() - item.at < 120000)
        void saveVideo(video, progress, item.src)
          .catch(downloadMessage)
          .then(notify);
      else notify("Clique com o botão direito no vídeo novamente.");
      reply({ ok: true });
      return;
    }
    if (m?.cmd === "orla-video-injected") {
      reply({ ready: true });
      return;
    }
    if (m?.cmd === "orla-video-pause" && !sender.tab) {
      if (source && source.id === m.id) source.video.pause();
      reply({ ok: true });
      return;
    }
    if (m?.cmd !== "orla-video-release" && m?.cmd !== "orla-video-ready")
      return;
    const item = [pending, source].find((entry) => entry && entry.id === m.id);
    if (m.cmd === "orla-video-ready") {
      reply({ ready: !!item?.video.isConnected });
      return;
    }
    if (item) {
      // Choosing another video in the same document must not leave two
      // soundtracks playing. Sending the same element again keeps its time.
      item.release(
        m.pause === true || !!(pending && pending.video !== item.video),
      );
      if (source === item) source = undefined;
      if (pending === item) pending = undefined;
    }
    reply({ ok: true });
  });
  // Called only from the isolated Orla toolbar's explicit user action.
  // Ambiguous grids require selecting the exact video by right click.
  if (window === top)
    scope.__orlaSceneAttach = async () => {
      const visible = Array.from(document.querySelectorAll("video")).filter(
        (v) => {
          const b = v.getBoundingClientRect();
          const style = getComputedStyle(v);
          return (
            b.width >= 120 &&
            b.height >= 70 &&
            b.bottom > 0 &&
            b.right > 0 &&
            b.left < innerWidth &&
            b.top < innerHeight &&
            v.readyState >= 2 &&
            v.videoWidth > 0 &&
            style.visibility === "visible" &&
            Number(style.opacity) > 0
          );
        },
      );
      const playing = visible.filter((v) => !v.paused && !v.ended);
      const targets = playing.length ? playing : visible;
      if (document.hidden || targets.length !== 1)
        throw Error(
          "Clique com o botão direito no vídeo desejado e escolha “Enviar para o Orla Player”.",
        );
      await start(targets[0], true);
    };
  async function start(video: Video, stay = false) {
    if (pending) throw Error("O player está abrindo.");
    const item = makeSource(video);
    item.preflight();
    const resume = !stay && (video.paused || video.ended);
    pending = item;
    try {
      if (resume) {
        if (video.ended) video.currentTime = 0;
        void video.play().catch(() => {});
      }
      const reply = await chrome.runtime.sendMessage({
        cmd: "orla-video-start",
        id: item.id,
        stay,
      });
      if (!reply?.ok)
        throw Error(reply?.error || "Não foi possível iniciar o player.");
      if (pending !== item) return;
      if (source && source !== item) source.release(source.video !== video);
      source = item;
    } catch (error) {
      if (resume && pending === item && video.isConnected) video.pause();
      throw error;
    } finally {
      if (source !== item) item.release(false);
      if (pending === item) pending = undefined;
    }
  }
  function menu(e: MouseEvent, video: Video) {
    clear();
    const host = node("div"),
      shadow = menuSurface(host);
    const panel = node("div", "panel");
    const originalFocus = document.activeElement;
    const listeners = new AbortController();
    const capture = { signal: listeners.signal, capture: true };
    const finish = (restore = false) => {
      listeners.abort();
      host.remove();
      if (
        restore &&
        originalFocus instanceof HTMLElement &&
        originalFocus.isConnected
      )
        originalFocus.focus({ preventScroll: true });
      if (clear === finish) clear = () => {};
    };
    clear = finish;
    const position = () => {
      const r = panel.getBoundingClientRect();
      const x = e.clientX || Math.round(innerWidth / 2),
        y = e.clientY || Math.round(innerHeight / 2);
      panel.style.left =
        bounded(
          x + r.width + 8 > innerWidth ? x - r.width : x,
          7,
          Math.max(7, innerWidth - r.width - 7),
        ) + "px";
      panel.style.top =
        bounded(
          y + r.height + 8 > innerHeight ? y - r.height : y,
          7,
          Math.max(7, innerHeight - r.height - 7),
        ) + "px";
    };
    const problem = (message: string) => {
      if (!host.isConnected) return;
      const info = node("div", "info", message);
      info.setAttribute("role", "status");
      const close = button("close", "Fechar", () => finish(true), "", true);
      panel.replaceChildren(info);
      const id = youtubeItem(new URL(location.href));
      if (
        id &&
        (message === missingStart || message === missingPart) &&
        !protectedVideo(video) &&
        videoSource(video) === selected
      ) {
        const retry = button(
          "rewind",
          "Recarregar e baixar",
          () => {
            retry.disabled = true;
            if (
              youtubeItem(new URL(location.href)) !== id ||
              videoSource(video) !== selected ||
              protectedVideo(video)
            )
              return problem("O vídeo mudou. Selecione o vídeo novamente.");
            void chrome.runtime
              .sendMessage({ cmd: "orla-video-retry", id })
              .then((r) => {
                if (r?.ok) finish();
                else problem("Não foi possível recarregar esta aba.");
              })
              .catch(() => problem("Não foi possível recarregar esta aba."));
          },
          "primary",
          true,
        );
        panel.append(retry);
      }
      if (message === unavailableVideo) {
        const split = button(
          "divide",
          "Usar Dividir páginas",
          () => {
            void chrome.runtime
              .sendMessage({ cmd: "orla-video-split" })
              .then((response) => {
                if (response?.ok) finish();
                else problem("A divisão não está disponível aqui.");
              })
              .catch(() => problem("A divisão não está disponível aqui."));
          },
          "primary",
          true,
        );
        panel.append(split);
      }
      panel.append(close);
      position();
      panel.querySelector("button")?.focus({ preventScroll: true });
    };
    const push = button(
      "video",
      "Enviar para o Orla Player",
      () => {
        push.disabled = true;
        void start(video).then(
          () => finish(),
          (err) => problem(err instanceof Error ? err.message : mediaText),
        );
      },
      "primary",
      true,
    );
    const selected = videoSource(video);
    const begin = (height?: number) => {
      panel.querySelectorAll("button").forEach((b) => (b.disabled = true));
      const state = node("div", "info", "Preparando download…");
      state.setAttribute("role", "status");
      panel.replaceChildren(state);
      void saveVideo(
        video,
        (cancel) => {
          finish(true);
          return progress(cancel);
        },
        selected,
        height,
      ).then(
        (message) => {
          if (host.isConnected) finish(true);
          notify(message);
        },
        (error) =>
          host.isConnected
            ? problem(downloadMessage(error))
            : notify(downloadMessage(error)),
      );
    };
    const download = button(
      "download",
      downloadVideoLabel,
      () => begin(),
      "download",
      true,
    );
    const toggle = button(
      video.paused ? "play" : "pause",
      video.paused ? "Reproduzir" : "Pausar",
      () => {
        if (video.paused) void video.play().catch(() => {});
        else video.pause();
        finish(true);
      },
      "",
      true,
    );
    panel.setAttribute("role", "menu");
    panel.setAttribute("aria-label", "Vídeo");
    if (
      handlesParts(video, selected) &&
      video.videoHeight &&
      !protectedVideo(video) &&
      Number.isFinite(video.duration)
    ) {
      const hint = node("span", "download-format", "Auto");
      hint.title = "Usar a qualidade atual quando disponível";
      hint.setAttribute("aria-hidden", "true");
      download.append(hint);
    }
    panel.append(push, download);
    if (canSelectQuality(video, selected)) {
      const choose = button(
        "settings",
        "Escolher qualidade",
        () => {
          choose.disabled = true;
          void availableQualities(video, selected, listeners.signal)
            .then((options) => {
              if (!host.isConnected || !choose.isConnected) return;
              panel.replaceChildren(
                node("div", "quality-title", "Qualidade do vídeo"),
              );
              options.forEach(({ height, bytes }, index) => {
                const label = height + "p";
                const pick = button(
                  "download",
                  label,
                  () => begin(height),
                  "quality",
                  true,
                );
                if (bytes)
                  pick.append(
                    node(
                      "small",
                      "quality-size",
                      (bytes / 1048576).toLocaleString("pt-BR", {
                        maximumFractionDigits: 1,
                      }) + " MiB",
                    ),
                  );
                else if (!index)
                  pick.append(
                    node("small", "quality-size", "Melhor disponível"),
                  );
                pick.setAttribute("role", "menuitem");
                panel.append(pick);
              });
              const back = button(
                "rewind",
                "Voltar",
                () => {
                  finish();
                  menu(e, video);
                },
                "",
                true,
              );
              back.setAttribute("role", "menuitem");
              panel.append(node("div", "rule"), back);
              position();
              panel.querySelector("button")?.focus({ preventScroll: true });
            })
            .catch((error) => {
              if (choose.isConnected) problem(downloadMessage(error));
            });
        },
        "choose-quality",
        true,
      );
      choose.append(icon("more"));
      panel.append(choose);
    }
    panel.append(node("div", "rule"), toggle);
    if (Number.isFinite(video.duration) && video.duration > 0)
      panel.append(
        button(
          "rewind",
          "Reproduzir do início",
          () => {
            video.currentTime = 0;
            void video.play().catch(() => {});
            finish(true);
          },
          "",
          true,
        ),
      );
    panel.append(
      node(
        "div",
        "help",
        handlesParts(video, selected)
          ? "Ao baixar, aguarde o aviso para fechar a aba."
          : "Para assistir no Orla Player, mantenha a aba aberta.",
      ),
      node("div", "help", "Shift + clique direito para o menu do site"),
    );
    panel
      .querySelectorAll("button")
      .forEach((b) => b.setAttribute("role", "menuitem"));
    shadow.append(panel);
    const fullscreen = document.fullscreenElement;
    if (fullscreen instanceof HTMLVideoElement) return finish();
    (fullscreen || document.documentElement).append(host);
    position();
    push.focus({ preventScroll: true });
    window.addEventListener(
      "pointerdown",
      (ev) => {
        if (ev.composedPath().includes(host)) return;
        finish();
      },
      capture,
    );
    window.addEventListener(
      "keydown",
      (ev) => {
        if (!ev.isTrusted) return;
        if (ev.key === "Escape") {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          finish(true);
          return;
        }
        if (!ev.composedPath().includes(host)) return;
        ev.stopImmediatePropagation();
        if (ev.key === "Tab") {
          finish(true);
          return;
        }
        const items = Array.from(
          panel.querySelectorAll<HTMLButtonElement>("button:enabled"),
        );
        if (!items.length) return;
        if (["ArrowUp", "ArrowDown", "Home", "End"].includes(ev.key)) {
          ev.preventDefault();
          const i = items.indexOf(shadow.activeElement as HTMLButtonElement);
          const next =
            ev.key === "Home"
              ? 0
              : ev.key === "End"
                ? items.length - 1
                : (i + (ev.key === "ArrowDown" ? 1 : -1) + items.length) %
                  items.length;
          items[next].focus({ preventScroll: true });
        }
      },
      capture,
    );
    // Moving focus between menu items or disabling Send also blurs a
    // button. Only leaving the window should dismiss an in-progress menu.
    window.addEventListener("blur", () => finish(), {
      signal: listeners.signal,
    });
    // A video's intrinsic size can change while the user is choosing a
    // command. Only a viewport resize moves the menu's coordinate system.
    window.addEventListener("resize", () => finish(), {
      signal: listeners.signal,
    });
    for (const ev of ["pagehide", "fullscreenchange"])
      window.addEventListener(ev, () => finish(), capture);
    // A simultaneous page scroll should never leave the menu over unrelated content.
    window.addEventListener("scroll", () => finish(), {
      signal: listeners.signal,
    });
  }
  window.addEventListener(
    "mousedown",
    (e) => {
      if (e.isTrusted)
        startAt = e.button === 2 ? [e.clientX, e.clientY] : undefined;
    },
    true,
  );
  window.addEventListener(
    "contextmenu",
    (e) => {
      if (!e.isTrusted || !chrome.runtime?.id) return;
      nativeTarget = undefined;
      if (
        e.shiftKey ||
        e.altKey ||
        document.fullscreenElement instanceof HTMLVideoElement
      ) {
        const video = clickedVideo(e);
        if (video)
          nativeTarget = {
            video: new WeakRef(video),
            src: videoSource(video),
            at: performance.now(),
          };
        return;
      }
      if (
        startAt &&
        e.button === 2 &&
        Math.max(
          Math.abs(e.clientX - startAt[0]),
          Math.abs(e.clientY - startAt[1]),
        ) >= 72
      )
        return;
      const video = clickedVideo(e);
      if (!video) return;
      try {
        menu(e, video);
      } catch {
        clear();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  window.addEventListener("pagehide", () => {
    clear();
    nativeTarget = undefined;
    notification?.remove();
    for (const item of [pending, source])
      if (item) {
        if (chrome.runtime?.id)
          void chrome.runtime
            .sendMessage({ cmd: "orla-video-end", id: item.id })
            .catch(() => {});
        item.release(false);
      }
    source = pending = undefined;
  });
}

if (document instanceof HTMLDocument && !scope.__orlaVideo?.()) listen();
