import { button, nameButton, node, surfaceRoot } from "./player-dom";
import { builtIn, customName, type SceneView } from "./scene-presets";
import type { Action } from "./pane-api";
declare const __ORLA_SCENE_CSS__: string;

// One toolbar for regular sites, the new tab and Spaces. The closed root
// keeps names and keystrokes local to the control. No user HTML is parsed.
export function createSceneBar(
  host: HTMLElement,
  act: (action: Action) => Promise<void>,
) {
  const shadow = surfaceRoot(host, __ORLA_SCENE_CSS__);
  const shell = node("section", "scene-shell");
  shell.setAttribute("aria-label", "Cenas do Orla");
  const line = node("div", "scene-controls"),
    brand = node("strong", "brand", "Cenas");
  const destinations = node("div", "destinations");
  destinations.setAttribute("role", "group");
  destinations.setAttribute("aria-label", "Cenas salvas");
  let state: SceneView;
  const go = (id: string) => {
    if (id) void act({ type: "selectScene", id, space: state.space });
  };
  const picks = builtIn.map((id, i) =>
    button(
      id,
      ["Conversar", "Trabalho", "Cinema"][i],
      () => go(id),
      "pick",
      true,
    ),
  );
  const all = node("select", "all"),
    extra = node("select", "more");
  for (const picker of [all, extra]) {
    picker.setAttribute(
      "aria-label",
      picker === all ? "Escolher cena" : "Outras cenas",
    );
    picker.addEventListener("change", (e) => {
      if (!e.isTrusted) return;
      go(picker.value);
    });
  }
  destinations.append(...picks, extra, all);
  const actions = node("div", "ops");
  const reverse = button(
    "flip",
    "Inverter lados",
    () => void act({ type: "sceneSwap" }),
  );
  const audio = button(
    "volume",
    "Silenciar nesta cena",
    () => void act({ type: "sceneSound" }),
  );
  const video = button(
    "video",
    "Usar vídeo desta página",
    () => void act({ type: "sceneVideo" }),
    "cta",
    true,
  );
  const page = button(
    "pages",
    "Ver página",
    () => void act({ type: "sceneStage" }),
    "cta",
    true,
  );
  const save = button(
    "save",
    "Salvar cena",
    () => void act({ type: "saveScene", space: state.space }),
    "cta save",
    true,
  );
  const add = button("add", "Nova cena", () => form("new"));
  const remove = button("remove", "Excluir cena", () => form("delete"));
  const close = button(
    "close",
    "Sair das Cenas e restaurar divisão",
    () => void act({ type: "scenes" }),
  );
  actions.append(video, page, reverse, audio, save, add, remove, close);
  line.append(brand, destinations, actions);
  const box = node("form", "scene-edit");
  const title = node("strong", "question"),
    input = node("input");
  input.type = "text";
  input.maxLength = 26;
  input.placeholder = "Nome da cena";
  input.setAttribute("aria-label", "Nome da cena");
  input.autocomplete = "off";
  input.spellcheck = false;
  input.addEventListener("input", () => input.setCustomValidity(""));
  const submit = node("button", "accept");
  submit.type = "submit";
  const cancel = button("close", "Cancelar", () => form());
  box.append(title, input, submit, cancel);
  box.hidden = true;
  shell.append(line, box);
  shadow.append(shell);
  let task: "new" | "delete" | undefined,
    source = "",
    target = "";
  function form(edit?: "new" | "delete") {
    const reset = builtIn.includes(state.active ?? "");
    const last = task;
    task = edit;
    target = state.active ?? "";
    source = state.space;
    box.hidden = !edit;
    line.hidden = !!edit;
    input.hidden = edit !== "new";
    input.required = !!edit && !input.hidden;
    input.value = "";
    input.setCustomValidity("");
    if (!edit) {
      if (last) (last === "new" ? add : remove).focus({ preventScroll: true });
      return;
    }
    const name = state.list.find((x) => x.id === target)?.name;
    title.textContent =
      edit === "new"
        ? "Nova cena"
        : (reset ? "Restaurar " : "Excluir ") + name + "?";
    submit.textContent =
      edit === "new" ? "Salvar" : reset ? "Restaurar" : "Excluir";
    (edit === "new" ? input : cancel).focus({ preventScroll: true });
  }
  box.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!e.isTrusted || !task || submit.disabled) return;
    if (task === "new") {
      try {
        customName(state.list, input.value);
      } catch (e) {
        input.setCustomValidity(
          e instanceof Error ? e.message : "Nome inválido.",
        );
        input.reportValidity();
        return;
      }
    }
    const action: Action =
      task === "new"
        ? { type: "saveScene", name: input.value, space: source }
        : { type: "deleteScene", id: target, space: source };
    submit.disabled = true;
    void act(action)
      .then(() => form())
      .finally(() => {
        submit.disabled = false;
      });
  });
  for (const type of ["keydown", "keyup", "keypress"] as const)
    shadow.addEventListener(type, (event) => {
      event.stopPropagation();
      if (
        type === "keydown" &&
        event instanceof KeyboardEvent &&
        event.isTrusted &&
        event.key === "Escape" &&
        !event.isComposing
      ) {
        event.preventDefault();
        if (task) form();
        else if (!event.repeat) void act({ type: "scenes" });
      }
    });
  function named(b: HTMLButtonElement, title: string, glyph: string) {
    if (b.title === title) return;
    nameButton(b, title, glyph);
    b.append(node("span", "", title));
  }
  let signature = "";
  return (s: SceneView) => {
    state = s;
    if (task && (source !== s.space || target !== (s.active ?? ""))) form();
    const key = JSON.stringify(s.list);
    if (key !== signature) {
      signature = key;
      for (const select of [all, extra]) {
        select.replaceChildren();
        const hint = node("option", "", select === all ? "Cenas" : "Mais");
        hint.value = "";
        hint.disabled = true;
        select.append(hint);
        for (const item of select === all ? s.list : s.list.slice(3)) {
          const option = node("option", "", item.name);
          option.value = item.id;
          select.append(option);
        }
      }
    }
    all.value = s.active ?? "";
    extra.hidden = s.list.length < 4;
    extra.value = s.active && !builtIn.includes(s.active) ? s.active : "";
    extra.classList.toggle("selected", !!extra.value);
    picks.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(s.active === builtIn[i])),
    );
    video.hidden = !s.canPlay || !s.active;
    page.hidden = !s.movie || !s.active || !s.canSave;
    named(
      page,
      s.stage ? "Ver página" : "Ampliar vídeo",
      s.stage ? "pages" : "enlarge",
    );
    audio.hidden = !s.active || !s.canListen;
    nameButton(
      audio,
      s.muted ? "Restaurar som anterior" : "Silenciar nesta cena",
      s.muted ? "quiet" : "volume",
    );
    audio.setAttribute("aria-pressed", String(s.muted));
    save.hidden = !s.active;
    save.disabled = !s.changed || !s.canSave;
    named(
      save,
      s.changed ? "Salvar cena" : "Cena salva",
      s.changed ? "save" : "done",
    );
    add.disabled = !s.canSave;
    remove.hidden = !s.active;
    const reset = builtIn.includes(s.active ?? "");
    nameButton(
      remove,
      reset ? "Restaurar cena original" : "Excluir cena",
      reset ? "rewind" : "remove",
    );
  };
}
