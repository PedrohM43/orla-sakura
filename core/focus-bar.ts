import {
  focusModes,
  soundModes,
  type FocusMode,
  type FocusState,
} from "./focus";
import type { Action } from "./pane-api";
declare const __ORLA_FOCUS_CSS__: string;

const shapes = {
  focus:
    "M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3 M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  together: "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM11 3v18M3 12h8",
  page: "M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 8h18M6 5.5h.1",
  player:
    "M20.5 10V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h5M12 12h10v8H12Z",
  app: "M5 3h14a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-9l-6 4v-4H3V5q0-2 2-2ZM7 9h10M7 13h6",
  speaker:
    "M11 4 5.7 9H2v6h3.7l5.3 5ZM15.5 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14",
};
function icon(name: keyof typeof shapes) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  const path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", shapes[name]);
  svg.append(path);
  return svg;
}
function part<T extends keyof HTMLElementTagNameMap>(
  tag: T,
  cls: string,
  text = "",
) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}

// Same isolated controls on the extension home and on arbitrary web pages.
// Keep focused buttons alive across menu acknowledgements and player updates.
export function createFocusBar(
  host: HTMLElement,
  act: (action: Action) => void,
) {
  const shadow = host.attachShadow({ mode: "closed" });
  const style = new CSSStyleSheet();
  style.replaceSync(__ORLA_FOCUS_CSS__);
  shadow.adoptedStyleSheets = [style];
  const strip = part("section", "strip");
  strip.setAttribute("aria-label", "Foco Inteligente");
  const meta = part("div", "meta");
  const title = part("span", "title");
  const hint = part("kbd", "restore", "Esc");
  hint.title = "Esc restaura a divisão anterior";
  title.append(icon("focus"), part("span", "text", "Foco"), hint);
  const sound = part("button", "sound");
  sound.type = "button";
  sound.setAttribute("role", "switch");
  sound.setAttribute("aria-label", "Som acompanha o foco");
  sound.title =
    "Som acompanha o foco entre a página e a aba do Player nesta janela. Juntos restaura o som anterior.";
  const mini = part("span", "mini", "Som automático");
  sound.append(
    part("span", "text", "Som acompanha o foco"),
    mini,
    part("span", "switch"),
  );
  const audio = part("div", "audio");
  const mixer = part("button", "mixer");
  mixer.type = "button";
  mixer.append(icon("speaker"));
  mixer.setAttribute("aria-label", "Escolher o som das abas");
  mixer.setAttribute("aria-controls", "focus-sources");
  mixer.setAttribute("aria-expanded", "false");
  audio.append(sound, mixer);
  meta.append(title, audio);
  const tray = part("section", "sources");
  tray.hidden = true;
  tray.id = "focus-sources";
  tray.setAttribute("aria-label", "Som das abas");
  const options = part("div", "options");
  const sourceButtons = soundModes.map((value) => {
    const button = part("button", "source");
    button.type = "button";
    button.addEventListener("click", (e) => {
      if (!e.isTrusted) return;
      act({ type: "focusAudio", value });
      expand(false);
      mixer.focus({ preventScroll: true });
    });
    options.append(button);
    return { value, button };
  });
  tray.append(
    options,
    part(
      "span",
      "note",
      "O Orla respeita o som que você desligou no site ou na aba.",
    ),
  );
  function expand(value: boolean) {
    tray.hidden = !value;
    mixer.setAttribute("aria-expanded", String(value));
    host.toggleAttribute("data-sound-open", value);
  }
  mixer.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    expand(!!tray.hidden);
    if (!tray.hidden && e.detail === 0)
      tray
        .querySelector<HTMLButtonElement>('[aria-pressed="true"]')
        ?.focus({ preventScroll: true });
  });
  const picks = part("div", "picks");
  picks.setAttribute("role", "group");
  picks.setAttribute("aria-label", "Escolher o que ganha espaço");
  strip.append(meta, picks, tray);
  shadow.append(strip);
  let current: FocusState;
  const select = (mode: FocusMode) => {
    expand(false);
    act({ type: "focus", mode: current.mode === mode ? "together" : mode });
  };
  const buttons = focusModes.map((mode) => {
    const button = part("button", mode);
    button.type = "button";
    const label = part("span", "label");
    const speaker = icon("speaker");
    speaker.classList.add("speaker");
    button.append(icon(mode), label, speaker);
    button.addEventListener("click", (e) => {
      if (e.isTrusted) select(mode);
    });
    picks.append(button);
    return { button, label, speaker, mode };
  });
  sound.addEventListener("click", (e) => {
    if (e.isTrusted) act({ type: "focusSound", value: !current.follow });
  });
  strip.addEventListener("keydown", (e) => {
    if (!e.isTrusted || e.isComposing) return;
    const escape =
      e.key === "Escape" &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      !e.metaKey &&
      !e.repeat;
    if (escape && !tray.hidden) {
      e.preventDefault();
      expand(false);
      mixer.focus({ preventScroll: true });
    } else if (escape && current.mode !== "together") {
      e.preventDefault();
      act({ type: "focus", mode: "together" });
    }
    if (
      ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) &&
      picks.contains(e.target as Node)
    ) {
      e.preventDefault();
      const visible = buttons.map((x) => x.button).filter((b) => !b.hidden);
      const i = visible.indexOf(e.target as HTMLButtonElement);
      const n = visible.length;
      visible[
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? n - 1
            : (i + n + (e.key === "ArrowRight" ? 1 : -1)) % n
      ].focus({ preventScroll: true });
    }
    e.stopPropagation();
  });
  for (const key of ["pointerdown", "pointerup", "keyup", "click", "dblclick"])
    strip.addEventListener(key, (e) => e.stopPropagation());
  return (s: FocusState) => {
    current = s;
    audio.hidden = !s.canFollow;
    if (!s.canFollow) expand(false);
    const audioNames = {
      original: "Original",
      page: s.page,
      player: "Player",
      silent: "Mudo",
    };
    for (const { button, value } of sourceButtons) {
      const label = audioNames[value];
      button.textContent = label;
      button.setAttribute(
        "aria-label",
        value === "silent"
          ? "Silenciar os dois vídeos"
          : value === "original"
            ? "Restaurar som original"
            : "Ouvir só " + label,
      );
      button.setAttribute(
        "aria-pressed",
        String(value === (s.listening ?? "original")),
      );
    }
    mixer.title = "Som das abas · " + audioNames[s.listening ?? "original"];
    mixer.classList.toggle(
      "active",
      !!s.listening && s.listening !== "original",
    );
    mixer.classList.toggle("silent", s.listening === "silent");
    sound.setAttribute("aria-checked", String(s.follow));
    hint.hidden = s.mode === "together";
    const names = {
      together: "Juntos",
      page: s.page,
      player: "Player",
      app: s.app || "Aplicativo",
    };
    for (const { button, mode, label, speaker } of buttons) {
      button.hidden =
        mode === "app" ? !s.app : mode === "player" ? !s.player : false;
      const name = names[mode];
      const selected = mode === s.mode;
      button.setAttribute("aria-pressed", String(selected));
      button.setAttribute(
        "aria-label",
        mode === "together" ? "Juntos" : "Focar " + name,
      );
      button.title =
        mode === "together" || selected
          ? "Restaurar divisão · Esc"
          : "Focar " + name;
      speaker.style.display = s.canFollow && mode === s.listening ? "" : "none";
      label.textContent = name;
    }
  };
}
