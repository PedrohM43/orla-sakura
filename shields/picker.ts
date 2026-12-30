import { allowedSelector } from "./personal";
declare const __ORLA_PICKER_CSS__: string;
type PickerWindow = typeof globalThis & { __orlaPickerClose?: () => void };
const previous = globalThis as PickerWindow;
const valid = /^[a-zA-Z_][a-zA-Z0-9_-]{0,78}$/;
function selectorFor(element: Element) {
  const unique = (candidate: string) => {
    if (!allowedSelector(candidate)) return false;
    const nodes = document.querySelectorAll(candidate);
    return nodes.length === 1 && nodes[0] === element;
  };
  let current: Element | null = element;
  let path = "";
  for (let n = 0; current && n < 7; n++, current = current.parentElement) {
    const tag = current.localName;
    if (!/^[a-z][a-z0-9-]{0,45}$/.test(tag) || tag === "body" || tag === "html")
      break;
    const tail = path ? " > " + path : "";
    if (valid.test(current.id) && unique("#" + current.id + tail))
      return "#" + current.id + tail;
    let name = tag;
    for (const token of Array.from(current.classList)
      .filter((c) => valid.test(c))
      .slice(0, 3)) {
      name += "." + token;
      if (unique(name + tail)) return name + tail;
    }
    let i = 1;
    for (
      let sibling = current.previousElementSibling;
      sibling;
      sibling = sibling.previousElementSibling
    )
      if (sibling.localName === tag) i++;
    path = name + ":nth-of-type(" + i + ")" + tail;
    if (n && unique(path)) return path;
  }
  return "";
}
function start() {
  previous.__orlaPickerClose?.();
  if (window !== top || !document.documentElement || !chrome.runtime?.id)
    return;
  // A site can register constructors for custom elements. Use a standard
  // host so its lifecycle remains private to our isolated world.
  const root = document.createElement("div");
  const shadow = root.attachShadow({ mode: "closed" });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(__ORLA_PICKER_CSS__);
  shadow.adoptedStyleSheets = [sheet];
  const make = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    content = "",
  ) => {
    const node = document.createElement(tag);
    node.textContent = content;
    return node;
  };
  const overlay = make("div"),
    mark = make("div"),
    box = make("section");
  overlay.className = "curtain";
  mark.className = "mark";
  mark.hidden = true;
  const heading = make("strong", "Bloquear elemento"),
    description = make("span", "Clique no que deseja ocultar. Esc para sair.");
  const controls = make("div"),
    back = make("button", "Cancelar"),
    ok = make("button", "Bloquear"),
    again = make("button", "Trocar");
  const move = make("button", "↑");
  move.type = "button";
  move.className = "move";
  const locate = () => {
    const top = box.classList.contains("top");
    move.title = top ? "Mover para baixo" : "Mover para cima";
    move.setAttribute("aria-label", move.title);
    move.textContent = top ? "↓" : "↑";
  };
  locate();
  move.onclick = (e) => {
    if (e.isTrusted) {
      box.classList.toggle("top");
      locate();
    }
  };
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Bloquear elemento");
  description.setAttribute("aria-live", "polite");
  for (const b of [back, ok, again]) {
    b.type = "button";
    b.setAttribute("aria-label", b.textContent!);
  }
  ok.className = "primary";
  ok.hidden = again.hidden = true;
  controls.className = "actions";
  controls.append(back, again, ok);
  box.append(move, heading, description, controls);
  shadow.append(overlay, mark, box);
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  let selected: Element | undefined,
    rule = "",
    saving = false;
  const focus = document.activeElement;
  const finish = () => {
    controller.abort();
    root.remove();
    if (focus instanceof HTMLElement && focus.isConnected)
      focus.focus({ preventScroll: true });
    if (previous.__orlaPickerClose === finish)
      delete previous.__orlaPickerClose;
  };
  previous.__orlaPickerClose = finish;
  const point = (e: MouseEvent) => {
    // The curtain receives every click, including ones above cross-site
    // frames. Inspect the element underneath without entering the frame.
    const target = document
      .elementsFromPoint(e.clientX, e.clientY)
      .find((el) => el !== root);
    if (
      !target ||
      target.closest(
        "dialog,[role=dialog],form,input,select,textarea,[contenteditable=true],button,video,audio",
      ) ||
      /^(html|body|main|form|video|audio|button|script|style|head)$/.test(
        target.localName,
      )
    )
      return;
    const rect = target.getBoundingClientRect();
    if (
      rect.width < 3 ||
      rect.height < 3 ||
      (rect.width >= innerWidth * 0.92 && rect.height >= innerHeight * 0.92)
    )
      return;
    return target;
  };
  const highlight = (target?: Element) => {
    if (!target?.isConnected) {
      mark.hidden = true;
      return;
    }
    const r = target.getBoundingClientRect();
    mark.hidden = false;
    Object.assign(mark.style, {
      left: r.left + "px",
      top: r.top + "px",
      width: r.width + "px",
      height: r.height + "px",
    });
  };
  const reset = () => {
    selected = undefined;
    rule = "";
    mark.hidden = true;
    again.hidden = ok.hidden = true;
    ok.disabled = false;
    description.textContent = "Clique no que deseja ocultar. Esc para sair.";
  };
  const capture = (e: Event) => {
    e.stopImmediatePropagation();
    e.preventDefault();
  };
  overlay.addEventListener(
    "pointermove",
    (e) => {
      if (!selected && e.isTrusted) highlight(point(e));
    },
    options,
  );
  for (const event of [
    "pointerdown",
    "mousedown",
    "pointerup",
    "mouseup",
    "auxclick",
    "contextmenu",
  ]) {
    overlay.addEventListener(
      event,
      (e) => {
        if (!e.isTrusted) return;
        capture(e);
        if (event === "contextmenu" && !saving) finish();
      },
      options,
    );
  }
  overlay.addEventListener(
    "click",
    (e) => {
      if (!e.isTrusted) return;
      capture(e);
      if (saving) return;
      reset();
      const target = point(e);
      const selector = target ? selectorFor(target) : "";
      if (!target || !selector) {
        description.textContent =
          "Escolha um bloco menor e fora de um formulário.";
        return;
      }
      selected = target;
      rule = selector;
      highlight(target);
      description.textContent = "Ocultar neste site · " + selector;
      ok.hidden = again.hidden = false;
      ok.focus({ preventScroll: true });
    },
    options,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.isTrusted && e.key === "Escape") {
        capture(e);
        if (!saving) finish();
      }
    },
    options,
  );
  window.addEventListener("scroll", () => highlight(selected), options);
  window.addEventListener("resize", () => highlight(selected), options);
  window.addEventListener("pagehide", finish, options);
  again.onclick = (e) => {
    if (e.isTrusted && !saving) reset();
  };
  back.onclick = (e) => {
    if (e.isTrusted && !saving) finish();
  };
  ok.onclick = async (e) => {
    if (!e.isTrusted || !selected || saving) return;
    if (
      !selected.isConnected ||
      document.querySelectorAll(rule).length !== 1 ||
      document.querySelector(rule) !== selected
    ) {
      reset();
      description.textContent =
        "A página mudou. Selecione o elemento novamente.";
      return;
    }
    saving = ok.disabled = true;
    const answer = await chrome.runtime
      .sendMessage({ cmd: "orla-shield-save", selector: rule })
      .catch(() => undefined);
    if (answer?.ok) {
      finish();
      return;
    }
    saving = false;
    reset();
    description.textContent =
      "Não foi possível salvar. Verifique os filtros no escudo.";
  };
  document.documentElement.append(root);
  back.focus({ preventScroll: true });
}
start();
