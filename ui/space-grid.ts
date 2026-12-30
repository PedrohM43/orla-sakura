import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { measure } from "../core/pane-layout";
import type { Space } from "../core/spaces";
import type { PageStatus } from "../core/pane-api";
import { tileUsage, type TileRow } from "../core/processes";
import { isPrivate } from "../core/context";
type Action = "back" | "reload" | "home";
type Report = PageStatus & { id: string; type: string };

export function useGrid(
  root: RefObject<HTMLElement | null>,
  space: Space,
  paused: boolean,
  focus?: number,
  monitor = false,
  onControl?: () => void,
) {
  const toggle = useRef(onControl);
  toggle.current = onControl;
  const [status, set] = useState<Record<number, Report>>({}),
    [error, warn] = useState("");
  const port = useRef<chrome.runtime.Port | null>(null);
  const send = useRef<(slot?: number, op?: Action) => void>(() => {});
  const [attempt, retry] = useState(0);
  const [usage, update] = useState<TileRow[]>([]);
  const lastSample = useRef(0);
  useLayoutEffect(() => {
    let active = true;
    const p = chrome.runtime.connect({ name: "orla-space-grid" });
    port.current = p;
    p.onMessage.addListener(
      ({ report, slot, error, ok, usage, toggleControl }) => {
        if (!active) return;
        if (toggleControl) {
          toggle.current?.();
          return;
        }
        if (usage && !isPrivate) {
          lastSample.current = Date.now();
          update(tileUsage(usage));
          return;
        }
        if (error) {
          warn(error);
          return;
        }
        if (ok) {
          warn("");
          return;
        }
        if (report?.type === "released") {
          set((old) => {
            const next = { ...old };
            delete next[slot];
            return next;
          });
          return;
        }
        if (
          report?.type === "status" ||
          report?.type === "error" ||
          report?.type === "hidden"
        )
          set((old) => ({ ...old, [slot]: report }));
      },
    );
    p.onDisconnect.addListener(() => {
      void chrome.runtime.lastError;
      if (!active) return;
      port.current = null;
      warn("Conexão com o painel encerrada.");
    });
    return () => {
      active = false;
      port.current = null;
      p.disconnect();
    };
  }, [attempt]);
  const sites = space.slots.some((s) => s.type === "site");
  useLayoutEffect(() => {
    update([]);
    if (!monitor || !sites || isPrivate || paused) return;
    const sample = () => {
      if (document.hidden || Date.now() - lastSample.current > 4000)
        update((old) => (old.length ? [] : old));
      if (document.hidden) return;
      try {
        port.current?.postMessage({ sample: true });
      } catch {}
    };
    const timer = window.setInterval(sample, 1100);
    document.addEventListener("visibilitychange", sample);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sample);
    };
  }, [monitor, sites, space.id, focus, paused, attempt]);
  useLayoutEffect(() => {
    const stage = root.current;
    if (!stage) return;
    let frame = 0,
      prev = "";
    const sync = (slot?: number, op?: Action) => {
      const obscured =
        document.hidden ||
        document.fullscreenElement ||
        paused ||
        document.querySelector(
          "dialog[open], .orla-drawer.overlay, .movie-card.floating",
        );
      const boxes = space.slots.map((s, i) => {
        if (obscured || s.type !== "site") return null;
        const el = stage.querySelector<HTMLElement>('[data-web="' + i + '"]');
        if (!el) return null;
        const bounds = el.getBoundingClientRect(),
          clip = stage.getBoundingClientRect();
        // Native child windows cannot be clipped by CSS. Never cover the toolbar.
        if (
          bounds.top < clip.top - 1 ||
          bounds.bottom > clip.bottom + 1 ||
          bounds.left < clip.left - 1 ||
          bounds.right > clip.right + 1
        )
          return null;
        return measure(el, "left") ?? null;
      });
      const msg = obscured
        ? { hide: true }
        : { space: space.id, boxes, slot, op };
      const key = JSON.stringify(msg);
      if (!op && prev === key) return;
      prev = key;
      try {
        port.current?.postMessage(msg);
      } catch {
        warn("A grade perdeu a conexão.");
      }
    };
    send.current = sync;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => sync());
    };
    const watch = () => {
      if (document.hidden) sync();
      else {
        prev = "";
        schedule();
      }
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(stage);
    for (const el of stage.querySelectorAll("[data-web]")) resize.observe(el);
    const mutation = new MutationObserver(schedule);
    const shell = stage.closest(".root");
    if (shell)
      mutation.observe(shell, {
        childList: true,
        attributes: true,
        attributeFilter: ["class", "style", "open"],
        subtree: true,
      });
    document.addEventListener("visibilitychange", watch);
    document.addEventListener("fullscreenchange", watch);
    document.addEventListener("scroll", schedule, true);
    window.addEventListener("focus", watch);
    window.addEventListener("resize", schedule);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutation.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("focus", watch);
      document.removeEventListener("visibilitychange", watch);
      document.removeEventListener("fullscreenchange", watch);
      document.removeEventListener("scroll", schedule, true);
    };
  }, [space, paused, attempt, root, focus]);
  return {
    usage: monitor && !isPrivate ? usage : [],
    report: (i: number) =>
      status[i]?.id === "space-" + space.id + "-" + i ? status[i] : undefined,
    error,
    control: (i: number, action: Action) => {
      if (error) retry((n) => n + 1);
      else send.current(i, action);
    },
  };
}
