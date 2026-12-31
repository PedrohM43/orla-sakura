import { pageInsets } from "./site-insets";
import { activeMusic, footerHeight, musicLabel } from "./music-api";
import { returnPageFocus } from "./page-focus";
import { railIcons } from "./rail-plan";
import { connectRailDrag, railClass } from "./rail-drag";
import { menuBase } from "./atmosphere";
import {
  arrange,
  readingLayout,
  floatingMovie,
  measure,
  headerHeight,
  iconWidth,
} from "./pane-layout";
import { createPlayer } from "./player-view";
import { createFocusBar } from "./focus-bar";
import { createSceneBar } from "./scene-bar";
import { chooseVideo, commandPlayer } from "./player-api";
import {
  appButton,
  PaneUnavailable,
  requestPane,
  type Action,
  type RailState,
} from "./pane-api";

declare const __ORLA_ART__: Record<string, string>;
declare const __ORLA_RAIL_CSS__: string;

// Both manifest injection and recovery after a live update can reach the
// same document. The guard belongs to the extension's isolated world.
const scope = globalThis as typeof globalThis & {
  __orlaSiteRail?: { alive: () => boolean; refresh: () => void };
};
// One isolated-world UI per top-level web document. Site code cannot
// inspect the closed shadow root, supply links, or synthesize button clicks.
if (window === top && document instanceof HTMLDocument) {
  if (scope.__orlaSiteRail?.alive()) scope.__orlaSiteRail.refresh();
  else install();
}

function install() {
  let root: HTMLDivElement | undefined;
  let shadow: ShadowRoot | undefined;
  const insets = pageInsets(adapt);
  let last = "",
    sequence = 0;
  let messageTimer = 0;
  let refreshing = false,
    ready = false;
  const style = new CSSStyleSheet();
  style.replaceSync(__ORLA_RAIL_CSS__);
  const artwork = new Map<string, Element>();
  const artworkSource = __ORLA_ART__;
  const el = (name: string, cls: string) => {
    const node = document.createElement(name);
    node.className = cls;
    return node;
  };
  function glyph(name: string) {
    if (!artwork.has(name)) {
      // Only build-time SVG constants enter the parser. Service and custom
      // names are assigned as text nodes separately.
      const svg = new DOMParser().parseFromString(
        artworkSource[name],
        "image/svg+xml",
      );
      const icon = svg.documentElement;
      if (icon.localName !== "svg") return document.createTextNode("•");
      // Bare JSX <svg> has no namespace when parsed as standalone XML.
      const copy = (node: Element) => {
        const dest = document.createElementNS(
          "http://www.w3.org/2000/svg",
          node.localName,
        );
        for (const a of node.attributes) dest.setAttribute(a.name, a.value);
        for (const child of node.children) dest.append(copy(child));
        return dest;
      };
      artwork.set(name, copy(icon));
    }
    return artwork.get(name)!.cloneNode(true);
  }
  function detach() {
    clearMusic();
    sceneBar = undefined;
    clearFocus();
    clearMovie();
    release();
    root?.remove();
    root = shadow = undefined;
    last = "";
    insets.stop();
  }
  function message(text: string, duration = 3300) {
    if (!shadow) return;
    clearTimeout(messageTimer);
    shadow.querySelector(".notice")?.remove();
    const node = el("div", "notice");
    node.setAttribute("role", "status");
    node.textContent = text;
    shadow.append(node);
    messageTimer = window.setTimeout(() => node.remove(), duration);
  }

  let state: RailState | undefined;
  returnPageFocus(() => !!state?.menuWidth || state?.drawer === "app");
  let sceneBar:
    | { host: HTMLDivElement; render: ReturnType<typeof createSceneBar> }
    | undefined;
  function scenes(s: RailState) {
    if (!shadow || !s.scenes) {
      sceneBar?.host.remove();
      sceneBar = undefined;
      return;
    }
    if (!sceneBar) {
      const host = document.createElement("div");
      host.className = "site-scenes";
      sceneBar = { host, render: createSceneBar(host, act) };
      shadow.append(host);
    }
    sceneBar.render(s.scenes);
  }
  let frame: HTMLIFrameElement | undefined;
  let timer = 0;
  let frameVersion = 0;
  let readyApp: string | undefined;
  let raf = 0;
  let focusBar:
    | {
        host: HTMLDivElement;
        render: ReturnType<typeof createFocusBar>;
        observer: ResizeObserver;
      }
    | undefined;
  function clearFocus() {
    focusBar?.observer.disconnect();
    focusBar?.host.remove();
    focusBar = undefined;
  }
  function focusHeight() {
    return Math.ceil(focusBar?.host.getBoundingClientRect().height ?? 0);
  }
  let minimum = 0;
  function layout(s: RailState) {
    return readingLayout(innerWidth, innerHeight, s, minimum);
  }
  function adapt() {
    // Measure only explicit pixel minima on the page shell. Reading the
    // scroll width here would feed our own previous inset back into layout.
    let next = 0;
    if (state?.player && !state.drawer && document.body) {
      for (const el of Array.from(document.body.children).slice(0, 24)) {
        if (!(el instanceof HTMLElement) || el.offsetHeight < 100) continue;
        const css = getComputedStyle(el);
        if (css.position !== "static" && css.position !== "relative") continue;
        if (/^[\d.]+px$/.test(css.minWidth))
          next = Math.max(next, Number.parseFloat(css.minWidth));
      }
    }
    if (next === minimum) return;
    minimum = next;
    queueMicrotask(() => {
      reserve();
      if (state?.menuWidth) update();
    });
  }
  function positionFocus(s: RailState) {
    if (!focusBar) return;
    const { width, offset } = layout(s);
    const style = focusBar.host.style;
    style.top = (s.sceneTop ?? 0) + "px";
    style.width = width + "px";
    style.left = style.right = "auto";
    style[s.side] = offset + "px";
  }
  function showFocus(s: RailState) {
    if (!shadow || !s.focus) {
      clearFocus();
      return;
    }
    if (!focusBar) {
      const host = document.createElement("div");
      host.className = "focus-bar";
      const render = createFocusBar(host, act);
      const observer = new ResizeObserver(reserve);
      focusBar = { host, render, observer };
      shadow.append(host);
      observer.observe(host);
    }
    positionFocus(s);
    focusBar.render(s.focus);
  }
  let movie:
    | {
        host: HTMLDivElement;
        ui: ReturnType<typeof createPlayer>;
        observer: ResizeObserver;
      }
    | undefined;
  function clearMovie() {
    if (!movie) return;
    movie.observer.disconnect();
    movie.ui.destroy();
    movie.host.remove();
    movie = undefined;
  }
  function showMovie(s: RailState) {
    if (!shadow || !s.player || s.hidden || !s.showPanel) {
      clearMovie();
      return;
    }
    if (!movie) {
      const host = document.createElement("div");
      host.className = "site-player";
      host.addEventListener(
        "orla-restore-focus",
        () =>
          void act(
            state?.stage
              ? { type: "scenes" }
              : { type: "focus", mode: "together" },
          ),
      );
      shadow.append(host);
      const observer = new ResizeObserver(reserve);
      movie = { host, ui: createPlayer(host, message), observer };
      observer.observe(host);
    }
    positionMovie(s);
    movie.ui.update(s.player);
  }
  function positionMovie(s: RailState) {
    if (!movie || !s.player) return;
    const { host } = movie;
    const { width, offset, occupied, floating, left, right, stacked } =
      layout(s);
    host.classList.toggle("stacked", stacked);
    host.classList.toggle(
      "film-column",
      !s.drawer && !floating && !stacked && !s.stage,
    );
    const top = s.sceneTop ?? 0;
    if (s.stage) {
      host.classList.remove("with-panel");
      host.dataset.scene =
        s.drawer === "notebook"
          ? "work"
          : s.drawer === "app"
            ? "chat"
            : "cinema";
      host.dataset.focus = "";
      host.setAttribute("data-fixed-player", "");
      Object.assign(host.style, {
        top: top + "px",
        bottom: "0px",
        left: left + "px",
        right: right + "px",
        width: "auto",
        height: "auto",
      });
      return;
    }
    delete host.dataset.scene;
    host.style.height = "auto";
    host.classList.toggle("with-panel", !!s.drawer && !floating);
    host.dataset.focus = s.focus?.mode ?? "";
    host.style.setProperty(
      "--film-edge",
      !floating && !s.drawer
        ? s.openSide === "right"
          ? "0 0 14px 0"
          : "0 0 0 14px"
        : "0px",
    );
    host.toggleAttribute("data-fixed-player", !floating);
    if (floating) {
      const rect = floatingMovie(
        innerWidth,
        innerHeight - top,
        s.side,
        occupied,
        s.player,
      );
      Object.assign(host.style, {
        width: rect.width + "px",
        left: rect.left + "px",
        right: "auto",
        top: rect.top === "auto" ? "auto" : rect.top + top + "px",
        bottom: rect.bottom === "auto" ? "auto" : rect.bottom + "px",
      });
    } else {
      Object.assign(host.style, {
        top: top + focusHeight() + "px",
        bottom: "auto",
        left: "auto",
        right: "auto",
        width: width + "px",
        [s.side]: offset + "px",
      });
    }
  }
  function playerButton(s: RailState) {
    if (!s.player) return message(chooseVideo);
    void commandPlayer(s.player.id, { kind: "close" }).catch(() =>
      message("O vídeo não está mais disponível."),
    );
  }
  function conceal() {
    if (readyApp)
      void requestPane({ type: "place", id: readyApp }).catch(() => {});
  }
  function release() {
    if (readyApp) conceal();
    clearTimeout(timer);
    frameVersion++;
    frame?.remove();
    frame = undefined;
    shadow?.querySelector(".missing")?.remove();
    ready = false;
    readyApp = undefined;
  }
  function reposition() {
    if (!frame || !state?.drawer || !state.showPanel) return;
    const { width, inline, offset, floating } = arrange(innerWidth, state);
    const y =
      (state.sceneTop ?? 0) +
      focusHeight() +
      (movie && !floating && !state.stage
        ? Math.ceil(movie.host.getBoundingClientRect().height)
        : 0);
    frame.style.top = y + "px";
    frame.style.height = "max(0px, calc(100dvh - " + y + "px))";
    const missing = shadow?.querySelector<HTMLElement>(".missing");
    if (missing) {
      missing.style.top = y + "px";
      missing.style.setProperty("--rail-inset", offset + "px");
    }
    frame.className = "drawer " + state.side + (inline ? "" : " overlay");
    frame.style.setProperty("--rail-inset", offset + "px");
    frame.style.width = width + "px";
    if (
      ready &&
      state.drawer === "app" &&
      state.current?.id === readyApp &&
      readyApp
    ) {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (
          !frame ||
          !state ||
          !readyApp ||
          state.drawer !== "app" ||
          state.current?.id !== readyApp ||
          !ready
        )
          return;
        const box = measure(frame, state.side, state.pair, headerHeight);
        void requestPane({ type: "place", id: readyApp, box }).catch(() => {});
      });
    }
  }
  let musicFrame: HTMLIFrameElement | undefined;
  function clearMusic() {
    musicFrame?.remove();
    musicFrame = undefined;
  }
  function musicPosition(s: RailState) {
    const compact = s.music?.quick
      ? "quick"
      : s.music?.mode === "footer"
        ? "footer"
        : undefined;
    if (
      !shadow ||
      !compact ||
      !s.music?.provider ||
      !s.showPanel ||
      s.hidden ||
      s.stage
    ) {
      clearMusic();
      return 0;
    }
    const { occupied, stacked } = layout(s);
    const edge = stacked ? layout(s).inset : occupied;
    const space = Math.max(0, innerWidth - edge);
    const quick = compact === "quick";
    const height = quick
      ? Math.min(280, Math.round(innerHeight * 0.8))
      : footerHeight(space);
    if (!musicFrame) {
      const slot = (musicFrame = document.createElement("iframe"));
      slot.title = "Controles do Orla Music";
      slot.referrerPolicy = "no-referrer";
      void chrome.runtime
        .sendMessage({ cmd: "orla-frame", music: true })
        .then(({ token }) => {
          if (!shadow || !token || musicFrame !== slot) return;
          slot.src = chrome.runtime.getURL("surface.html") + "#" + token;
          shadow.append(slot);
        })
        .catch(() => {
          if (musicFrame === slot) clearMusic();
        });
    }
    musicFrame.className = "music-slot " + compact;
    Object.assign(musicFrame.style, {
      width: (quick ? Math.min(320, Math.max(0, space - 16)) : space) + "px",
      height: height + "px",
      left: "auto",
      right: "auto",
      [s.side]: edge + (quick ? 8 : 0) + "px",
    });
    return quick ? 0 : height;
  }
  function reserve() {
    if (!state || !root) return;
    const { left, right, railOffset, stacked } = layout(state);
    shadow
      ?.querySelector("nav")
      ?.style.setProperty(state.side, railOffset + "px");
    positionFocus(state);
    positionMovie(state);
    const filmHeight =
      stacked && movie
        ? Math.ceil(movie.host.getBoundingClientRect().height) + focusHeight()
        : 0;
    insets.set(
      left,
      right,
      (state.sceneTop ?? 0) + filmHeight,
      musicPosition(state),
    );
    reposition();
  }
  function blocked() {
    if (!shadow || ready || !frame) return;
    frame.remove();
    const box = el("div", "missing " + state?.side);
    if (state)
      box.style.setProperty(
        "--rail-inset",
        arrange(innerWidth, state).offset + "px",
      );
    const title = el("span", "reason");
    title.textContent =
      "Esta página não conseguiu exibir os controles do Orla.";
    const direct = document.createElement("button");
    direct.textContent = "Usar o painel do navegador";
    direct.addEventListener("click", (e) => {
      if (e.isTrusted) void act({ type: "fallback" });
    });
    box.append(title, direct);
    shadow.append(box);
    reposition();
  }
  async function showSurface() {
    if (!state?.drawer || state.hidden || !state.showPanel) {
      release();
      return;
    }
    if (frame) {
      reposition();
      return;
    }
    const mark = ++frameVersion;
    const slot = document.createElement("iframe");
    slot.title = "Painel do Orla";
    slot.allow = "clipboard-write";
    slot.referrerPolicy = "no-referrer";
    slot.className = "drawer " + state.side;
    frame = slot;
    try {
      const { token } = await chrome.runtime.sendMessage({ cmd: "orla-frame" });
      if (!shadow || slot !== frame || mark !== frameVersion) return;
      if (!token) throw Error();
      // This is only an extension document. Remote applications are never
      // framed in a visited page and get no extension API or content script.
      slot.src = chrome.runtime.getURL("surface.html") + "#" + token;
      shadow.append(slot);
      timer = window.setTimeout(blocked, 7000);
      reposition();
    } catch {
      if (slot === frame) blocked();
    }
  }
  async function act(action: Action) {
    const rev = ++sequence;
    try {
      if (action.type === "sceneVideo") {
        const attach = (
          globalThis as { __orlaSceneAttach?: () => Promise<void> }
        ).__orlaSceneAttach;
        if (!attach || !state?.scenes?.canPlay) throw Error(chooseVideo);
        await attach();
        update();
        return;
      }
      const result = await requestPane(action);
      if (action.type === "selectScene" && result.scenes?.appNotice)
        message(result.scenes.appNotice);
      if (rev === sequence) render(result);
      else update();
    } catch (error) {
      message(
        error instanceof Error
          ? error.message
          : "Não foi possível atualizar a barra.",
      );
    }
  }
  function render(s: RailState) {
    state = s;
    if (
      document.fullscreenElement ||
      s.role === "off" ||
      (!s.showRail &&
        (!s.showPanel ||
          (!s.drawer && !s.player && !s.scenes && !s.music?.provider) ||
          s.hidden)) ||
      !document.documentElement
    ) {
      detach();
      return;
    }
    if (!root?.isConnected) {
      clearFocus();
      sceneBar = undefined;
      clearMovie();
      release();
      last = "";
      root = document.createElement("div");
      shadow = root.attachShadow({ mode: "closed" });
      shadow.adoptedStyleSheets = [style];
      root.lang = "pt-BR";
      root.dir = "ltr";
      document.documentElement.append(root);
    }
    const key = JSON.stringify([
      s.side,
      s.openSide,
      s.showRail,
      s.slimRail,
      s.railPx,
      s.railPlan,
      s.expanded,
      s.spaceId,
      s.scenes,
      s.stage,
      s.sceneTop,
      s.focus,
      s.menuWidth,
      s.tone,
      s.autoTone,
      s.black,
      s.showPanel,
      s.drawer,
      s.hidden,
      s.apps,
      s.resting,
      s.current?.id,
      s.pair,
      s.pinned,
      s.width,
      s.player,
      s.heldVideo,
      s.music,
    ]);
    if (key === last) {
      // Returning to this tab may only change the active receiver. Even
      // with identical rail state, resume a player that handed off its port.
      movie?.ui.sync();
      reposition();
      return;
    }
    last = key;
    scenes(s);
    showFocus(s);
    showMovie(s);
    const previous = shadow!.activeElement?.getAttribute("aria-label");
    const scroll = shadow!.querySelector(".items")?.scrollTop || 0;
    if (s.current?.id !== readyApp) readyApp = undefined;
    if (!s.showRail || s.menuWidth) {
      shadow!.querySelector("nav")?.remove();
      reserve();
      void showSurface();
      return;
    }
    const right = s.side === "right";
    const bar = el("nav", (s.hidden ? "handle " : "rail ") + s.side);
    if (!s.hidden) {
      bar.style.width = iconWidth(s.slimRail, s.railPx) + "px";
      bar.style.top = (s.sceneTop ?? 0) + "px";
      bar.className += railClass(s);
    }
    bar.style.backgroundColor = menuBase(
      s.tone || "sakura",
      !!s.autoTone,
      s.black,
    );
    bar.setAttribute("aria-label", "Barra do Orla");
    function button(
      title: string,
      icon: string,
      action: Action | (() => void),
      pressed?: boolean,
      name?: string,
    ) {
      const b = document.createElement("button");
      b.type = "button";
      b.title = title;
      b.setAttribute("aria-label", title);
      if (icon === "spaces") {
        b.title += " · Botão direito para os layouts do Player";
        b.addEventListener("contextmenu", (e) => {
          if (!e.isTrusted) return;
          e.preventDefault();
          e.stopPropagation();
          void act({ type: "scenes" });
        });
      }
      if (pressed !== undefined)
        b.setAttribute("aria-pressed", String(pressed));
      if (Object.hasOwn(artworkSource, icon)) b.append(glyph(icon));
      else {
        const letter = el("span", "letter");
        letter.textContent = Array.from(name || "?")[0].toUpperCase();
        b.append(letter);
      }
      b.addEventListener("click", (e) => {
        if (!e.isTrusted) return;
        e.preventDefault();
        e.stopPropagation();
        if (typeof action === "function") action();
        else void act(action);
      });
      return b;
    }
    if (s.hidden) {
      bar.append(button("Mostrar barra do Orla", "show", { type: "toggle" }));
    } else {
      const logo = button("Início do Orla", "wave", { type: "home" });
      logo.className = "brand";
      bar.append(
        logo,
        button("Espaços de trabalho", "spaces", { type: "spaces" }),
        button(
          "Meu espaço",
          "panel",
          { type: "panel" },
          s.drawer === "panel" || s.drawer === "divide",
        ),
        el("span", "rule"),
      );
      const list = el("div", "items");
      list.append(
        button(
          s.heldVideo
            ? "Voltar ao vídeo"
            : s.player
              ? "Fechar o Orla Player e pausar"
              : "Orla Player",
          "video",
          s.heldVideo
            ? { type: "musicMode", mode: "hidden" }
            : () => playerButton(s),
          !!s.player,
        ),
        button(
          musicLabel,
          s.music?.mode === "hidden" && s.music?.provider ? "beats" : "music",
          { type: "music" },
          activeMusic(s),
        ),
      );
      connectRailDrag(list, s.spaceId ?? "personal", act);
      for (const app of railIcons(s)) {
        const { action, pressed } = appButton(s, app.id);
        const open = s.expanded === app.id;
        const b = app.folder
          ? button(
              "Pasta " + app.name,
              open ? "folderOpen" : "folder",
              { type: "folder", id: app.id },
              open ||
                !!(
                  s.drawer === "app" &&
                  s.current &&
                  app.folder.items.includes(s.current.id)
                ),
            )
          : button(app.name, "app-" + app.id, action, pressed, app.name);
        if (app.folder) b.setAttribute("aria-expanded", String(open));
        b.title =
          app.name +
          " · " +
          (app.folder ? app.folder.items.length + " apps" : app.host);
        b.draggable = true;
        b.dataset.orlaItem = app.id;
        b.className =
          (app.folder ? "folder" : app.child ? "social child" : "social") +
          (s.resting.includes(app.id) ? " resting" : "");
        b.addEventListener("contextmenu", (e) => {
          if (e.isTrusted) {
            e.preventDefault();
            void act({ type: "apps" });
          }
        });
        list.append(b);
      }
      list.append(
        button(
          "Adicionar aplicativo",
          "add",
          { type: "apps" },
          s.drawer === "apps",
        ),
      );
      const bottom = el("div", "bottom");
      bottom.append(
        button(
          "Orla Control",
          "control",
          { type: "control" },
          s.drawer === "control",
        ),
        button(
          s.pair ? "Gerenciar divisão" : "Dividir páginas",
          "divide",
          { type: "divide" },
          s.pair || s.drawer === "divide",
        ),
        button(
          right ? "Mover barra para a esquerda" : "Mover barra para a direita",
          right ? "left" : "right",
          { type: "move", side: right ? "left" : "right" },
        ),
        button(
          "Bloqueador de anúncios",
          "shield",
          { type: "shield" },
          s.drawer === "shield",
        ),
        button("Extensões e Chrome Web Store", "extensions", {
          type: "extensions",
        }),
        button(
          "Histórico",
          "history",
          { type: "history" },
          s.drawer === "history",
        ),
        button("Ocultar barra do Orla", right ? "hideRight" : "hideLeft", {
          type: "toggle",
        }),
        button(
          "Configurações da barra",
          "options",
          { type: "options" },
          s.drawer === "options",
        ),
      );
      bar.append(list, bottom);
    }
    bar.addEventListener("keydown", (e) => {
      if (!e.isTrusted || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
        return;
      if (e.key === "Escape" && s.drawer) {
        e.stopPropagation();
        void act(s.scenes ? { type: "scenes" } : { type: "hide" });
        return;
      }
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
      const buttons = Array.from(bar.querySelectorAll("button"));
      const i = buttons.indexOf(e.target as HTMLButtonElement);
      e.stopPropagation();
      e.preventDefault();
      const next =
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? buttons.length - 1
            : (i + buttons.length + (e.key === "ArrowUp" ? -1 : 1)) %
              buttons.length;
      buttons[next].focus({ preventScroll: true });
      buttons[next].scrollIntoView({ block: "nearest" });
    });
    shadow!.querySelector("nav")?.remove();
    shadow!.prepend(bar);
    const items = bar.querySelector(".items");
    if (items) items.scrollTop = scroll;
    if (previous) {
      const buttons = Array.from(bar.querySelectorAll("button"));
      (
        buttons.find((b) => b.getAttribute("aria-label") === previous) ||
        buttons[0]
      ).focus({ preventScroll: true });
    }
    reserve();
    void showSurface();
  }

  async function refresh() {
    if (document.hidden || !document.documentElement) return;
    if (document.fullscreenElement) {
      void requestPane({ type: "state" }).catch(() => {});
      conceal();
      detach();
      return;
    }
    const rev = ++sequence;
    try {
      const result = await requestPane({ type: "state" }, undefined, minimum);
      if (rev === sequence) render(result);
    } catch (error) {
      if (rev !== sequence) return;
      if (error instanceof PaneUnavailable && chrome.runtime?.id) return;
      detach();
    }
  }
  function update() {
    if (refreshing) return;
    refreshing = true;
    queueMicrotask(() => {
      refreshing = false;
      void refresh();
    });
  }
  scope.__orlaSiteRail = { alive: () => !!chrome.runtime?.id, refresh: update };
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (
      msg?.cmd === "orla-login-notice" &&
      !sender.tab &&
      ["https://www.instagram.com", "https://www.facebook.com"].includes(
        location.origin,
      )
    ) {
      // A fast document can finish loading before the rail is mounted.
      const show = () => {
        message(
          "Orla · Durante o login, Instagram e Facebook podem reconhecer sua sessão nas outras abas deste perfil. A permissão dura até 5 minutos.",
          8500,
        );
        reply({ shown: !!shadow });
      };
      if (shadow) show();
      else window.setTimeout(show, 300);
      return true;
    }
    if (msg?.cmd === "orla-player-surface") {
      reply({
        available: !!document.documentElement && !document.fullscreenElement,
      });
      return;
    }
    if (msg?.cmd === "refresh-rail") {
      reply({ rail: true });
      update();
    }
    if (msg?.cmd === "orla-surface-ready" && frame) {
      clearTimeout(timer);
      ready = true;
      readyApp = msg.app || undefined;
      reposition();
      update();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) conceal();
    else update();
  });
  document.addEventListener("fullscreenchange", update);
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (
        e.isTrusted &&
        state?.music?.quick &&
        !document.hidden &&
        e.target !== root
      )
        void act({ type: "musicMode", mode: "dismiss" });
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.isTrusted &&
        e.key === "Escape" &&
        state?.music?.quick &&
        !e.isComposing &&
        !e.defaultPrevented &&
        !document.fullscreenElement &&
        !document.querySelector("dialog:modal")
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void act({ type: "musicMode", mode: "dismiss" });
        return;
      }
      if (
        e.isTrusted &&
        e.key === "Escape" &&
        state?.scenes &&
        !state.focusActive &&
        !document.fullscreenElement &&
        !e.defaultPrevented &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        !e.metaKey &&
        !e.isComposing &&
        !document.querySelector("dialog:modal, :popover-open") &&
        !(
          e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable]")
        ) &&
        (!movie || shadow?.activeElement !== movie.host) &&
        (!sceneBar || shadow?.activeElement !== sceneBar.host)
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void act({ type: "scenes" });
        return;
      }
      if (
        !e.isTrusted ||
        e.key !== "Escape" ||
        e.defaultPrevented ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        document.fullscreenElement ||
        !focusBar ||
        !state?.focusActive ||
        !root?.isConnected ||
        (focusBar.host.hasAttribute("data-sound-open") &&
          shadow?.activeElement === focusBar.host) ||
        (movie && shadow?.activeElement === movie.host) ||
        document.querySelector("dialog:modal, :popover-open")
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) void act({ type: "focus", mode: "together" });
    },
    true,
  );
  window.addEventListener("pagehide", () => {
    conceal();
    detach();
  });
  window.addEventListener("pageshow", update);
  document.addEventListener("DOMContentLoaded", reserve, { once: true });
  let resizing = 0;
  window.addEventListener("resize", () => {
    reserve();
    if (!state?.menuWidth) return;
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(update);
  });
  // Reserve the edge as soon as the document exists. A remote blocking
  // script or a delayed body should never hold the menu behind DOM ready.
  if (document.documentElement) update();
  else {
    const observer = new MutationObserver(() => {
      if (document.documentElement) {
        observer.disconnect();
        update();
      }
    });
    observer.observe(document, { childList: true });
  }
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", update, { once: true });
}
