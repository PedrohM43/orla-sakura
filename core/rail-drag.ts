import type { Action, RailState } from "./pane-api";

// The active drag lives in this document only. Dropping an external file,
// link or text on an icon cannot edit a user's toolbar.
export function connectRailDrag(
  root: HTMLElement,
  space: string,
  act: (a: Action) => void,
) {
  const events = new AbortController();
  let pressed: HTMLElement | undefined,
    source: HTMLElement | undefined,
    target: HTMLElement | undefined;
  const get = (e: Event) => {
    const row =
      e.target instanceof Element
        ? e.target.closest<HTMLElement>("[data-orla-item]")
        : null;
    return row && root.contains(row) ? row : undefined;
  };
  function finish() {
    source?.removeAttribute("data-moving");
    target?.removeAttribute("data-drop");
    pressed = source = target = undefined;
  }
  // Dragging can start after the scrollable strip has shifted (a new
  // folder, auto-scroll). Keep the icon pressed, never its new neighbour.
  root.addEventListener(
    "pointerdown",
    (e) => {
      if (e.isTrusted && e.button === 0) pressed = get(e);
    },
    { signal: events.signal },
  );
  root.addEventListener(
    "pointerup",
    () => {
      pressed = undefined;
    },
    { signal: events.signal },
  );
  root.addEventListener(
    "dragstart",
    (e) => {
      if (!e.isTrusted || !e.dataTransfer) return;
      const item = pressed ?? get(e);
      if (item && !root.contains(item)) {
        e.preventDefault();
        finish();
        return;
      }
      if (!item || !(e.target instanceof HTMLElement) || !e.target.draggable)
        return;
      finish();
      source = item;
      source.dataset.moving = "";
      e.stopPropagation();
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("application/x-orla-rail", "move");
    },
    { signal: events.signal },
  );
  root.addEventListener(
    "dragover",
    (e) => {
      if (!source || !e.isTrusted || !e.dataTransfer) return;
      const item = get(e);
      if (item !== target) {
        target?.removeAttribute("data-drop");
        target = item;
      }
      if (!target || target === source) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      target.dataset.drop = "";
    },
    { signal: events.signal },
  );
  root.addEventListener(
    "drop",
    (e) => {
      const id = source?.dataset.orlaItem,
        onto = get(e)?.dataset.orlaItem;
      if (!id || !e.isTrusted) return;
      e.preventDefault();
      e.stopPropagation();
      finish();
      if (onto && onto !== id)
        act({ type: "organize", space, edit: { op: "drop", id, onto } });
    },
    { signal: events.signal },
  );
  root.addEventListener("dragend", finish, { signal: events.signal });
  return () => {
    finish();
    events.abort();
  };
}
export function railClass(s: RailState) {
  return (s.railPx ?? (s.slimRail ? 34 : 46)) <= 40 ? " slim" : "";
}
