import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import type { Companion } from "../core/companion";
import { nextWalk, perch, type FriendLayout } from "../core/companion-layout";

export function useReducedMotion() {
  const [reduce, set] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => set(query.matches);
    query.addEventListener("change", change);
    change();
    return () => query.removeEventListener("change", change);
  }, []);
  return reduce;
}

export function useVisibleTab() {
  const [visible, set] = useState(!document.hidden);
  useEffect(() => {
    const update = () => set(!document.hidden);
    document.addEventListener("visibilitychange", update);
    update();
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

type Visit = {
  from: FriendLayout;
  turn: number;
  trip?: ReturnType<typeof nextWalk>;
};

// Move the click target and artwork together, without rerendering React on
// every frame. Hops spend more time in the air than on the ground.
function frames(from: FriendLayout, trip: ReturnType<typeof nextWalk>) {
  const dx = trip.to.x - from.x,
    dy = from.bottom - trip.to.bottom;
  const frame = (
    offset: number,
    progress: number,
    easing: string,
  ): Keyframe => ({
    offset,
    transform: "translate3d(" + dx * progress + "px," + dy * progress + "px,0)",
    easing,
  });
  if (trip.gait !== "hop") {
    return [
      frame(0, 0, "cubic-bezier(.42,0,.73,.54)"),
      frame(0.16, 0.11, "linear"),
      frame(0.84, 0.89, "cubic-bezier(.27,.46,.58,1)"),
      frame(1, 1, "linear"),
    ];
  }
  const n = trip.duration / trip.period;
  const list: Keyframe[] = [];
  for (let i = 0; i < n; i++) {
    list.push(
      frame(i / n, i / n, "ease-in"),
      frame((i + 0.14) / n, i / n, "cubic-bezier(.32,.08,.64,.97)"),
      frame((i + 0.85) / n, (i + 1) / n, "ease-out"),
    );
  }
  list.push(frame(1, 1, "linear"));
  return list;
}

export function useWalk(
  scene: RefObject<HTMLDivElement | null>,
  home: FriendLayout | undefined,
  avatar: Companion["avatar"],
  held: boolean,
) {
  const [visit, setVisit] = useState<Visit>();
  const current = visit && visit.from.track === home?.track ? visit : undefined;
  const from = current?.from ?? home;
  const trip = current?.trip;
  const turn = current?.turn ?? 0;
  const animation = useRef<Animation | null>(null);

  useEffect(() => {
    if (!from?.track.walk || held || trip) return;
    const timer = window.setTimeout(
      () => {
        setVisit({ from, turn, trip: nextWalk(from, turn, avatar) });
      },
      turn ? 6200 + (turn % 4) * 1250 : 3650,
    );
    return () => clearTimeout(timer);
  }, [from, avatar, trip, turn, held]);

  useLayoutEffect(() => {
    const node = scene.current;
    if (!trip || !from || !node) return;
    const movement = node.animate(frames(from, trip), {
      duration: trip.duration,
      fill: "forwards",
      id: "orla-walk",
    });
    animation.current = movement;
    movement.onfinish = () => setVisit({ from: trip.to, turn: trip.turn });
    return () => {
      animation.current = null;
      movement.onfinish = null;
      movement.cancel();
    };
  }, [from, trip, scene]);

  // Never move away from someone trying to click. Commit the painted position
  // before removing the transform, so the speech bubble and chat follow too.
  useLayoutEffect(() => {
    const node = scene.current;
    if (!held || !node || !trip || !from || !animation.current) return;
    const dx = new DOMMatrixReadOnly(getComputedStyle(node).transform).m41;
    setVisit({ from: perch(from.track, from.x + dx), turn: trip.turn });
  }, [held, from, trip, scene]);

  return { layout: from, trip };
}

// A passive glance, local to the new tab. No animation loop when the pointer
// is still, or when the mascot, tab or operating system disables animation.
export function useGlance(
  face: RefObject<HTMLButtonElement | null>,
  enabled: boolean,
) {
  useEffect(() => {
    const node = face.current;
    if (!node || !enabled) return;
    let pending = 0,
      x = 0,
      y = 0;
    const glance = (u: number, v: number) => {
      node.style.setProperty("--gaze-x", (2.05 * u).toFixed(2) + "px");
      node.style.setProperty("--gaze-y", (1.7 * v).toFixed(2) + "px");
      node.style.setProperty("--byte-x", (8 * u).toFixed(2) + "px");
      node.style.setProperty("--byte-y", (5 * v).toFixed(2) + "px");
      node.style.setProperty("--tilt", (u * 4.4).toFixed(2) + "deg");
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      x = event.clientX;
      y = event.clientY;
      if (pending) return;
      pending = requestAnimationFrame(() => {
        pending = 0;
        const b = node.getBoundingClientRect();
        const dx = x - b.left - b.width * 0.49,
          dy = y - b.top - b.height * 0.43;
        const length = Math.max(1, b.width * 0.42, Math.hypot(dx, dy));
        glance(dx / length, dy / length);
      });
    };
    const reset = () => {
      cancelAnimationFrame(pending);
      pending = 0;
      glance(0, 0);
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", reset);
    return () => {
      reset();
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", reset);
    };
  }, [face, enabled]);
}
