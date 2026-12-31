import {
  bounded,
  commandPlayer,
  receiverName,
  unavailableVideo,
  momentLimit,
  stamp,
  type Chapter,
  type Corner,
  type MediaPacket,
  type MediaRequest,
  type PlayerAction,
  type PlayerInfo,
  type PlayerPrefs,
} from "./player-api";
import { button, nameButton, node, surfaceRoot } from "./player-dom";
import { downloadVideoLabel } from "./video-file";

declare const __ORLA_PLAYER_CSS__: string;

export function createPlayer(
  host: HTMLElement,
  onMessage: (text: string) => void,
) {
  const shadow = surfaceRoot(host, __ORLA_PLAYER_CSS__);
  let info: PlayerInfo | undefined,
    destroyed = false,
    suspended = false;
  let port: chrome.runtime.Port | undefined;
  let connected = false,
    waiting = false,
    attempts = 0,
    started = 0;
  let idle = 0,
    poll = 0,
    watchdog = 0,
    retry = 0,
    alertTimer = 0;
  let current: MediaPacket | undefined,
    chapterList: Chapter[] = [];
  let currentList: "tabs" | "chapters" = "tabs",
    listKey = "",
    selectedChapter = -2,
    firstPicture = true;
  const events = new AbortController();
  const card = node("section", "card"),
    screen = node("div", "screen"),
    view = node("canvas", "film");
  const paint = view.getContext("2d", { alpha: false });
  const sourceTab = button(
    "origin",
    "Devolver aba ao navegador",
    () => act({ kind: "return" }),
    "source-tab",
  );
  const sourceLabel = node("span", "source-label");
  sourceLabel.dir = "auto";
  const badge = node("i", "source-logo");
  badge.setAttribute("aria-hidden", "true");
  sourceTab.prepend(badge, sourceLabel);
  sourceTab.hidden = true;
  const top = node("div", "top tools"),
    bottom = node("div", "bottom tools");
  const controls = node("div", "controls"),
    clock = node("span", "clock");
  const message = node("div", "notice"),
    loading = node("span", "loading", "Abrindo vídeo…");
  const settings = node("section", "settings"),
    extras = node("section", "extras"),
    choices = node("div", "choices");
  const rows = node("div", "rows");
  const mode = button(
    "video",
    "Flutuar",
    () => act({ kind: "float" }),
    "mode",
    true,
  );
  const size = button(
    "enlarge",
    "Ampliar",
    () => act({ kind: "size" }),
    "size",
  );
  const gear = button(
    "gear",
    "Configurações do player",
    () => openSettings(!!settings.hidden),
    "gear",
  );
  const close = button("close", "Fechar e pausar", () =>
    act({ kind: "close" }),
  );
  const play = button(
    "pause",
    "Pausar",
    () => control({ op: "toggle" }),
    "play",
  );
  const sound = button(
    "volume",
    "Silenciar",
    () => control({ op: "mute" }),
    "sound",
  );
  const returnButton = button(
    "origin",
    "Voltar à aba do vídeo",
    () => act({ kind: "return" }),
    "origin",
  );
  const seek = node("input", "timeline");
  seek.type = "range";
  seek.min = "0";
  seek.max = "1";
  seek.value = "0";
  seek.step = "0.1";
  seek.disabled = true;
  seek.setAttribute("aria-label", "Posição do vídeo");
  gear.setAttribute("aria-expanded", "false");
  card.setAttribute("aria-label", "Orla Player");
  screen.setAttribute("role", "group");
  screen.setAttribute("aria-label", "Controles do vídeo");
  view.setAttribute("aria-label", "Imagem do vídeo da aba de origem");
  message.hidden = settings.hidden = extras.hidden = true;
  message.setAttribute("role", "status");
  const errorBox = node("div", "failure");
  errorBox.hidden = true;
  const problem = node("span");
  const again = button(
    "rewind",
    "Tentar de novo",
    () => {
      attempts = 0;
      disconnect();
      connect();
    },
    "",
    true,
  );
  const origin = button(
    "origin",
    "Ir ao vídeo",
    () => act({ kind: "return" }),
    "",
    true,
  );
  const stop = button("close", "Fechar", () => act({ kind: "close" }));
  const actionRow = node("div", "failure-actions");
  const divide = button(
    "divide",
    "Dividir páginas",
    () => act({ kind: "split" }),
    "",
    true,
  );
  actionRow.append(again, divide, origin, stop);
  errorBox.append(problem, actionRow);
  top.append(mode, node("span", "fill"), size, gear, close);
  controls.append(play, sound, clock, node("span", "fill"), returnButton);
  bottom.append(seek, controls);
  screen.append(view, loading, top, bottom, message, errorBox, settings);
  extras.append(choices, rows);
  const marks = node("section", "marks");
  const markTitle = node("div", "mark-heading");
  const markTimes = node("div", "mark-times");
  const markCount = node("small");
  const markAdd = button(
    "add",
    "Marcar momento",
    () => {
      if (!current || current.live || current.end <= current.start) return;
      const at = Math.floor(current.time);
      if (info?.moments?.includes(at)) {
        announce("Momento já marcado em " + stamp(at));
        return;
      }
      act({ kind: "mark", at });
    },
    "mark-add",
    true,
  );
  markAdd.disabled = true;
  marks.hidden = true;
  markTitle.append(node("strong", "", "Momentos do vídeo"), markCount, markAdd);
  marks.append(markTitle, markTimes);
  let markKey: string | undefined;
  function renderMarks(
    times: number[] = [],
    names: Record<number, string> = {},
  ) {
    const key = JSON.stringify([times, names]);
    if (markKey === key) return;
    markKey = key;
    markCount.textContent = times.length + " / " + momentLimit;
    markTimes.replaceChildren();
    for (const at of times) {
      const group = node("div", "mark-time");
      const jump = button("play", "Ir para " + stamp(at), () =>
        control({ op: "seek", value: at }),
      );
      jump.append(node("time", "", stamp(at)));
      const label = names[at] ?? "";
      if (label) {
        const text = node("span", "moment-name", label);
        text.dir = "auto";
        jump.append(text);
        jump.title = jump.ariaLabel = "Ir para " + stamp(at) + " · " + label;
      }
      const edit = button("edit", "Nomear momento em " + stamp(at), () => {
        const field = node("input", "moment-title");
        field.type = "text";
        field.value = label;
        field.dir = "auto";
        field.maxLength = 48;
        field.autocomplete = "off";
        field.placeholder = "Nome do momento";
        field.setAttribute("aria-label", field.placeholder);
        const restore = () => {
          group.replaceChildren(jump, edit, remove);
          edit.focus({ preventScroll: true });
        };
        const save = () => {
          const name = field.value;
          restore();
          if (name !== label) act({ kind: "nameMoment", at, label: name });
        };
        field.addEventListener("keydown", (e) => {
          e.stopPropagation();
          if (!e.isTrusted || e.isComposing || e.repeat) return;
          if (e.key === "Enter") {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            restore();
          }
        });
        group.replaceChildren(
          field,
          button("done", "Salvar nome do momento", save),
          button("close", "Cancelar edição do momento", restore),
        );
        field.focus();
        field.select();
      });
      const remove = button("close", "Remover marca em " + stamp(at), () =>
        act({ kind: "unmark", at }),
      );
      group.append(jump, edit, remove);
      markTimes.append(group);
    }
    if (!times.length)
      markTimes.append(
        node(
          "small",
          "",
          "Marque um trecho para voltar a ele enquanto o Player estiver aberto.",
        ),
      );
  }
  card.append(sourceTab, screen, marks, extras);
  shadow.append(card);
  const setText = (el: Element, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };
  function reveal() {
    clearTimeout(idle);
    card.classList.add("engaged");
    if (!destroyed)
      idle = window.setTimeout(() => card.classList.remove("engaged"), 2350);
  }
  function announce(text: string) {
    clearTimeout(alertTimer);
    message.textContent = text;
    message.hidden = false;
    alertTimer = window.setTimeout(() => (message.hidden = true), 3200);
  }
  function act(action: PlayerAction) {
    if (!info) return;
    void commandPlayer(info.id, action).catch((err) => {
      if (!destroyed) {
        if (action.kind === "corner" && settling?.corner === action.corner)
          releasePosition();
        const text =
          err instanceof Error
            ? err.message
            : "Não foi possível alterar o player.";
        announce(text);
        onMessage(text);
      }
    });
  }
  function control(m: MediaRequest) {
    if (!port || !connected) {
      announce("Reconectando ao vídeo…");
      return;
    }
    const link = port;
    try {
      link.postMessage(m);
      reveal();
      schedule(40);
    } catch {
      lost(link);
    }
  }
  function openSettings(show: boolean) {
    settings.hidden = !show;
    gear.setAttribute("aria-expanded", String(show));
    if (show) {
      settings.scrollTop = 0;
      back.focus({ preventScroll: true });
    } else gear.focus({ preventScroll: true });
    reveal();
  }
  const back = button("close", "Fechar configurações", () =>
    openSettings(false),
  );
  const prefsHead = node("div", "prefs-head");
  prefsHead.append(node("strong", "", "Orla Player"), back);
  settings.setAttribute("aria-label", "Configurações do player");
  settings.append(prefsHead);
  settings.append(
    button(
      "download",
      downloadVideoLabel,
      () => {
        openSettings(false);
        control({ op: "download" });
      },
      "option",
      true,
    ),
  );
  const switches = new Map<keyof PlayerPrefs, HTMLButtonElement>();
  for (const [key, text, glyph] of [
    ["minimal", "Minimalista", "compact"],
    ["tabs", "Abas", "pages"],
    ["chapters", "Capítulos", "chapters"],
  ] as const) {
    const entry = button(
      glyph,
      text,
      () => {
        if (!info) return;
        act({ kind: "preference", key, value: !info[key] });
      },
      "option",
      true,
    );
    entry.setAttribute("role", "switch");
    entry.append(node("i", "switch"));
    switches.set(key, entry);
    settings.append(entry);
  }
  const volume = node("input"),
    rate = node("select");
  volume.type = "range";
  volume.min = "0";
  volume.max = "1";
  volume.step = ".05";
  volume.value = "1";
  volume.setAttribute("aria-label", "Volume");
  rate.setAttribute("aria-label", "Velocidade");
  for (const n of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) {
    const option = node("option", "", String(n).replace(".", ",") + "×");
    option.value = String(n);
    rate.append(option);
  }
  rate.value = "1";
  for (const [caption, field] of [
    ["Volume", volume],
    ["Velocidade", rate],
  ] as const) {
    const wrap = node("label", "option");
    wrap.append(node("span", "", caption), field);
    settings.append(wrap);
  }
  volume.oninput = (e) => {
    if (e.isTrusted) control({ op: "volume", value: volume.valueAsNumber });
  };
  rate.onchange = (e) => {
    if (e.isTrusted) control({ op: "rate", value: Number(rate.value) });
  };

  const tabButton = button("pages", "Abas", () => showList("tabs"), "", true);
  const chapButton = button(
    "chapters",
    "Capítulos",
    () => showList("chapters"),
    "",
    true,
  );
  choices.append(tabButton, chapButton);
  function showList(list: "tabs" | "chapters") {
    currentList = list;
    renderList();
  }
  function renderList() {
    if (!info) return;
    extras.hidden = info.floating || (!info.chapters && !info.tabs);
    if (extras.hidden) {
      rows.replaceChildren();
      listKey = "";
      return;
    }
    if (!info.tabs) currentList = "chapters";
    if (!info.chapters) currentList = "tabs";
    const tabs = currentList === "tabs";
    const key = JSON.stringify([
      tabs,
      info.tabs,
      info.chapters,
      tabs ? info.pages : chapterList,
    ]);
    if (key === listKey) return;
    listKey = key;
    tabButton.hidden = !info.tabs;
    chapButton.hidden = !info.chapters;
    tabButton.setAttribute("aria-pressed", String(tabs));
    chapButton.setAttribute("aria-pressed", String(!tabs));
    const scroll = rows.scrollTop;
    rows.replaceChildren();
    if (tabs) {
      for (const page of info.pages || []) {
        const linked = button(
          page.source ? "video" : "pages",
          page.title,
          () => act({ kind: "tab", tab: page.id }),
          "item",
          true,
        );
        linked.setAttribute("aria-current", String(page.active));
        linked.dir = "auto";
        rows.append(linked);
      }
    } else {
      for (const entry of chapterList) {
        const go = button(
          "play",
          entry.label,
          () => control({ op: "seek", value: entry.at }),
          "item",
          true,
        );
        go.prepend(node("time", "", stamp(entry.at)));
        rows.append(go);
      }
      if (!chapterList.length)
        rows.append(
          node("p", "", "Nenhum capítulo publicado para este vídeo."),
        );
      selectedChapter = -2;
      markChapter();
    }
    rows.scrollTop = scroll;
  }
  function markChapter() {
    if (currentList !== "chapters" || !current || extras.hidden) return;
    const at = chapterList.findLastIndex((c) => c.at <= current!.time);
    if (at === selectedChapter) return;
    selectedChapter = at;
    rows
      .querySelectorAll("button")
      .forEach((item, i) =>
        item.setAttribute("aria-current", String(i === at)),
      );
  }
  let seeking = false;
  seek.onpointerdown = () => (seeking = true);
  seek.onpointerup =
    seek.onpointercancel =
    seek.onblur =
      () => (seeking = false);
  seek.oninput = (e) => {
    if (e.isTrusted) setText(clock, stamp(seek.valueAsNumber));
  };
  seek.onchange = (e) => {
    seeking = false;
    if (e.isTrusted) control({ op: "seek", value: seek.valueAsNumber });
  };
  function status(m: MediaPacket) {
    // Never retain an encoded frame in the UI state.
    current = { ...m, picture: undefined };
    const unavailable = m.live || m.end <= m.start;
    if (marks.hidden !== unavailable) marks.hidden = unavailable;
    if (markAdd.disabled !== unavailable) markAdd.disabled = unavailable;
    card.classList.toggle("paused", m.paused);
    const quiet = m.muted || m.volume === 0;
    nameButton(
      play,
      m.paused ? "Reproduzir" : "Pausar",
      m.paused ? "play" : "pause",
    );
    nameButton(
      sound,
      quiet ? "Ativar som" : "Silenciar",
      quiet ? "quiet" : "volume",
    );
    if (shadow.activeElement !== volume)
      volume.value = String(m.muted ? 0 : m.volume);
    if (shadow.activeElement !== rate) rate.value = String(m.rate);
    if (!seeking) {
      const clockText = m.live
        ? "Ao vivo"
        : stamp(m.time) + " / " + stamp(m.end);
      setText(clock, clockText);
      seek.disabled = m.end <= m.start;
      if (!seek.disabled) {
        seek.min = String(m.start);
        seek.max = String(m.end);
        seek.value = String(m.time);
        seek.setAttribute("aria-valuetext", clockText);
        seek.style.setProperty(
          "--pos",
          bounded((100 * (m.time - m.start)) / (m.end - m.start), 0, 100) + "%",
        );
      }
    }
    if (m.chapters && info?.chapters) {
      chapterList = m.chapters;
      renderList();
    }
    markChapter();
  }

  let moving:
    | { x: number; y: number; w: number; h: number; id: number; moved: boolean }
    | undefined;
  let ignoreClick = false;
  // Keep the last drag position until the selected corner reaches this
  // document. Removing the override immediately flashes the old corner
  // when the native toolbar is still refreshing.
  let settling: { corner: Corner; timer: number } | undefined;
  function releasePosition() {
    clearTimeout(settling?.timer);
    settling = undefined;
    host.classList.remove("moving-player");
    host.style.removeProperty("--move-x");
    host.style.removeProperty("--move-y");
  }
  view.onclick = (e) => {
    if (!e.isTrusted || ignoreClick) return;
    control({ op: "toggle" });
  };
  view.onpointerdown = (e) => {
    ignoreClick = false;
    if (
      !info?.floating ||
      host.hasAttribute("data-fixed-player") ||
      !e.isTrusted ||
      e.button !== 0 ||
      !e.isPrimary
    )
      return;
    const r = host.getBoundingClientRect();
    moving = {
      x: e.clientX - r.x,
      y: e.clientY - r.y,
      w: r.width,
      h: r.height,
      id: e.pointerId,
      moved: false,
    };
    view.setPointerCapture(e.pointerId);
  };
  view.onpointermove = (e) => {
    if (!moving || moving.id !== e.pointerId) return;
    const r = host.getBoundingClientRect();
    const x = bounded(e.clientX - moving.x, 0, innerWidth - moving.w);
    const y = bounded(e.clientY - moving.y, 0, innerHeight - moving.h);
    if (!moving.moved && Math.hypot(x - r.x, y - r.y) < 4) return;
    moving.moved = true;
    if (settling) releasePosition();
    ignoreClick = true;
    card.classList.add("dragging");
    host.style.setProperty("--move-x", x + "px");
    host.style.setProperty("--move-y", y + "px");
    host.classList.add("moving-player");
  };
  function endMove(e: PointerEvent) {
    if (!moving || moving.id !== e.pointerId) return;
    const r = host.getBoundingClientRect(),
      moved = moving.moved;
    moving = undefined;
    card.classList.remove("dragging");
    if (moved && e.type !== "pointercancel") {
      const top = r.y + r.height / 2 < innerHeight / 2,
        left = r.x + r.width / 2 < innerWidth / 2;
      const corner = top ? (left ? "tl" : "tr") : left ? "bl" : "br";
      if (corner === info?.corner) releasePosition();
      else
        settling = { corner, timer: window.setTimeout(releasePosition, 1500) };
      act({ kind: "corner", corner });
    } else if (moved) releasePosition();
    reveal();
  }
  view.onpointerup = view.onpointercancel = view.onlostpointercapture = endMove;
  screen.onpointerenter = screen.onpointermove = screen.onpointerdown = reveal;
  screen.onpointerleave = (e) => {
    if (e.pointerType === "mouse" && !moving) card.classList.remove("engaged");
  };
  card.addEventListener("keydown", (e) => {
    if (!e.isTrusted) return;
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      if (!settings.hidden) openSettings(false);
      else if (info?.floating) act({ kind: "float" });
      else if (
        (host.dataset.scene ||
          (host.dataset.focus && host.dataset.focus !== "together")) &&
        !e.repeat &&
        !e.isComposing &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.shiftKey &&
        !e.metaKey
      )
        host.dispatchEvent(new Event("orla-restore-focus"));
    } else if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      settings.hidden &&
      errorBox.hidden &&
      !(e.target instanceof HTMLInputElement) &&
      !(e.target instanceof HTMLSelectElement)
    ) {
      if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        if (!e.repeat) control({ op: "toggle" });
      }
      if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        if (!e.repeat) control({ op: "mute" });
      }
      if (
        current &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight") &&
        current.end > current.start
      ) {
        e.preventDefault();
        control({
          op: "seek",
          value: current.time + (e.key === "ArrowRight" ? 10 : -10),
        });
      }
    }
  });
  for (const key of ["pointerdown", "pointerup", "keydown", "keyup", "click"]) {
    card.addEventListener(key, (e) => e.stopPropagation());
  }
  screen.oncontextmenu = (e) => {
    if (e.shiftKey || !e.isTrusted) return;
    e.preventDefault();
    openSettings(true);
  };
  function available() {
    return (
      !destroyed &&
      !suspended &&
      !!info &&
      host.isConnected &&
      !document.hidden &&
      !document.fullscreenElement
    );
  }
  function disconnect() {
    clearTimeout(poll);
    clearTimeout(retry);
    clearTimeout(watchdog);
    const previous = port;
    port = undefined;
    connected = false;
    waiting = false;
    try {
      previous?.disconnect();
    } catch {}
  }
  function fail(text: string) {
    disconnect();
    const protectedVideo = text === unavailableVideo;
    problem.textContent = protectedVideo
      ? "Este vídeo só pode continuar no site de origem."
      : text;
    divide.hidden = !protectedVideo;
    again.hidden = protectedVideo;
    loading.hidden = true;
    errorBox.hidden = false;
    settings.hidden = true;
    gear.setAttribute("aria-expanded", "false");
  }
  function lost(p: chrome.runtime.Port) {
    if (port !== p) return;
    disconnect();
    if (!available()) return;
    if (++attempts <= 3) retry = window.setTimeout(connect, attempts * 400);
    else fail("O player perdeu a conexão com o vídeo.");
  }
  function schedule(ms: number) {
    if (!available() || !connected || waiting) return;
    clearTimeout(poll);
    poll = window.setTimeout(pull, Math.max(0, ms));
  }
  function pull() {
    if (waiting || !port || !connected || !available()) return;
    const p = port;
    waiting = true;
    started = performance.now();
    const width = Math.ceil(view.clientWidth * bounded(devicePixelRatio, 1, 2));
    watchdog = window.setTimeout(() => lost(p), 6000);
    try {
      p.postMessage({ op: "next", width, chapters: info?.chapters === true });
    } catch {
      lost(p);
    }
  }
  async function receive(p: chrome.runtime.Port, m: MediaPacket) {
    if (p !== port || !waiting) return;
    if (m.picture) {
      const bytes = atob(m.picture.slice(m.picture.indexOf(",") + 1));
      const bin = new Uint8Array(bytes.length);
      for (let i = 0; i < bin.length; i++) bin[i] = bytes.charCodeAt(i);
      const image = await createImageBitmap(
        new Blob([bin], { type: "image/jpeg" }),
      );
      try {
        if (p !== port || !available()) return;
        if (view.width !== image.width) view.width = image.width;
        if (view.height !== image.height) view.height = image.height;
        paint!.drawImage(image, 0, 0);
        loading.hidden = true;
        firstPicture = false;
      } finally {
        image.close();
      }
    }
    if (p !== port) return;
    status(m);
    waiting = false;
    attempts = 0;
    clearTimeout(watchdog);
    schedule(
      (m.paused ? 350 : firstPicture ? 120 : 1000 / 30) -
        (performance.now() - started),
    );
  }
  function connect() {
    if (!available() || port) return;
    errorBox.hidden = true;
    loading.hidden = !firstPicture;
    let p: chrome.runtime.Port;
    try {
      p = chrome.runtime.connect({ name: receiverName + info!.id });
    } catch {
      fail("Reabra a página para reconectar o player.");
      return;
    }
    port = p;
    watchdog = window.setTimeout(() => lost(p), 5000);
    p.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      lost(p);
    });
    p.onMessage.addListener((m) => {
      if (p !== port) return;
      if (m?.kind === "handoff") sleepView();
      else if (m?.kind === "ready") {
        connected = true;
        renderList();
        clearTimeout(watchdog);
        pull();
      } else if (m?.kind === "frame")
        void receive(p, m).catch(() => {
          if (port === p) fail("Não foi possível exibir este vídeo.");
        });
      else if (m?.kind === "failed") fail(m.message);
      else if (m?.kind === "denied" || m?.kind === "notice")
        announce(m.message);
    });
  }
  function sleepView() {
    disconnect();
    // A long browsing session should not keep a decoded image in every
    // previously visited tab. A new receiver always asks for a fresh frame.
    if (!firstPicture) {
      view.width = view.height = 1;
      firstPicture = true;
      current = undefined;
      marks.hidden = true;
      markAdd.disabled = true;
      chapterList = [];
      listKey = "";
      markKey = undefined;
      rows.replaceChildren();
    }
  }
  function sync() {
    if (!available()) sleepView();
    else if (errorBox.hidden) connect();
  }
  for (const event of ["visibilitychange", "fullscreenchange"])
    document.addEventListener(event, sync, { signal: events.signal });
  window.addEventListener("pagehide", sleepView, { signal: events.signal });
  window.addEventListener("pageshow", sync, { signal: events.signal });
  function update(next: PlayerInfo, blocked = false) {
    if (
      settling &&
      (info?.id !== next.id ||
        !next.floating ||
        settling.corner === next.corner)
    )
      releasePosition();
    if (info?.id !== next.id) {
      disconnect();
      attempts = 0;
      firstPicture = true;
      view.width = 320;
      view.height = 180;
      current = undefined;
      chapterList = [];
      listKey = "";
      loading.hidden = true;
      errorBox.hidden = true;
      settings.hidden = true;
      gear.setAttribute("aria-expanded", "false");
      card.classList.remove("engaged", "paused");
    }
    suspended = blocked;
    // Media progress can redraw the list before the settings write is
    // acknowledged. Select the newly enabled list on that acknowledgement.
    if (info?.id === next.id) {
      if (!info.tabs && next.tabs) currentList = "tabs";
      if (!info.chapters && next.chapters) currentList = "chapters";
    }
    info = next;
    renderMarks(next.moments, next.momentNames);
    if (!info.chapters) chapterList = [];
    card.classList.toggle("minimal", info.minimal);
    card.classList.toggle("floating", info.floating);
    sourceTab.hidden = !info.sourceTitle || info.floating;
    sourceLabel.textContent = info.sourceTitle || "";
    sourceTab.title =
      (info.sourceTitle || "YouTube") + " · Devolver aba ao navegador";
    nameButton(
      returnButton,
      info.sourceHere
        ? "Ver o vídeo na página original"
        : "Voltar à aba do vídeo",
      "origin",
    );
    const text = info.floating ? "Encaixar" : "Flutuar";
    if (mode.title !== text) {
      nameButton(mode, text, info.floating ? "dock" : "video");
      mode.append(node("span", "", text));
    }
    size.hidden = !info.floating;
    nameButton(
      size,
      info.large ? "Reduzir" : "Ampliar",
      info.large ? "compact" : "enlarge",
    );
    switches.forEach((button, key) =>
      button.setAttribute("aria-checked", String(next[key])),
    );
    renderList();
    sync();
  }
  return {
    update,
    sync,
    destroy() {
      destroyed = true;
      releasePosition();
      disconnect();
      events.abort();
      clearTimeout(idle);
      clearTimeout(alertTimer);
      view.width = view.height = 0;
      shadow.replaceChildren();
    },
  };
}
