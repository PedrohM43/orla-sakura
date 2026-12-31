import { strip } from "../shields/params";
import { returnPageFocus } from "./page-focus";
if (window !== top) returnPageFocus(() => true);
if (document instanceof HTMLDocument)
  void chrome.runtime.sendMessage({ cmd: "orla-shield-page" }).catch(() => {});
// The page handles the original click and performs its own sign-in. Only
// signal an explicit choice on the login page. Never inspect form fields.
if (window.top === window && location.origin === "https://www.instagram.com") {
  document.addEventListener(
    "click",
    (event) => {
      if (
        !event.isTrusted ||
        event.button !== 0 ||
        document.visibilityState !== "visible" ||
        !/^\/(?:accounts\/login\/?)?$/.test(location.pathname) ||
        !(event.target instanceof Element)
      )
        return;
      const button = event.target.closest<HTMLElement>(
        'button, [role="button"], a[href]',
      );
      if (!button || button.matches(':disabled, [aria-disabled="true"]'))
        return;
      const label = (
        button.getAttribute("aria-label") ||
        button.innerText ||
        ""
      )
        .trim()
        .replace(/\s+/g, " ");
      if (
        /^(?:(?:entrar|continuar) com(?: o)?|log in with|continue with|iniciar sesión con|continuar con|se connecter avec|continuer avec) facebook$/i.test(
          label,
        )
      )
        void chrome.runtime
          .sendMessage({ cmd: "instagram-login-intent" })
          .catch(() => {});
    },
    true,
  );
}
let changed = false,
  playing = false;
const signal = () =>
  chrome.runtime
    .sendMessage({ cmd: "activity", changed, playing })
    .catch(() => {});
document.addEventListener(
  "input",
  (e) => {
    if (e.isTrusted && !changed) {
      changed = true;
      signal();
    }
  },
  true,
);
document.addEventListener(
  "submit",
  () => {
    changed = false;
    signal();
  },
  true,
);
for (const event of ["playing", "pause", "ended"])
  document.addEventListener(
    event,
    () => {
      playing = [...document.querySelectorAll("audio,video")].some(
        (el) => !(el as HTMLMediaElement).paused,
      );
      signal();
    },
    true,
  );
document.addEventListener(
  "click",
  (event) => {
    if (!event.isTrusted) return;
    const anchor = event
      .composedPath()
      .find((x) => x instanceof HTMLAnchorElement) as
      HTMLAnchorElement | undefined;
    if (!anchor || anchor.hasAttribute("download")) return;
    const raw = anchor.getAttribute("href"),
      old = anchor.href,
      clean = strip(old);
    if (old !== clean && raw !== null) {
      anchor.href = clean;
      setTimeout(() => {
        if (anchor.href === clean) anchor.setAttribute("href", raw);
      }, 0);
    }
  },
  true,
);
if (window.top === window) {
  const clean = strip(location.href);
  if (clean !== location.href)
    try {
      history.replaceState(history.state, "", clean);
    } catch {}
}
let busy = 0,
  transfer = 0;
const start = performance.now();
if (window.top === window) {
  try {
    new PerformanceObserver((entries) => {
      for (const e of entries.getEntries())
        if (e.entryType === "longtask") busy += e.duration;
        else transfer += (e as PerformanceResourceTiming).transferSize || 0;
    }).observe({ entryTypes: ["longtask", "resource", "navigation"] });
  } catch {}
}
chrome.runtime.onMessage.addListener((msg, _, reply) => {
  if (msg.cmd === "metrics")
    reply({
      changed,
      playing,
      transfer,
      busy,
      elapsed: performance.now() - start,
      heap: (performance as any).memory?.usedJSHeapSize,
    });
  if (msg.cmd === "crop") {
    const el = document.createElement("div");
    Object.assign(el.style, {
      position: "fixed",
      inset: "0",
      cursor: "crosshair",
      zIndex: 2147483647,
      background: "#0004",
    });
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed",
      border: "2px solid #fff",
      background: "#ffffff30",
      pointerEvents: "none",
    });
    el.append(box);
    document.documentElement.append(el);
    let x = 0,
      y = 0;
    const end = () => {
      el.remove();
      removeEventListener("keydown", esc, true);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        end();
        reply(null);
      }
    };
    addEventListener("keydown", esc, true);
    el.onpointerdown = (e) => {
      if (!e.isTrusted) return;
      x = e.clientX;
      y = e.clientY;
      el.setPointerCapture(e.pointerId);
      el.onpointermove = (m) =>
        Object.assign(box.style, {
          left: Math.min(m.clientX, x) + "px",
          top: Math.min(m.clientY, y) + "px",
          width: Math.abs(m.clientX - x) + "px",
          height: Math.abs(m.clientY - y) + "px",
        });
      el.onpointerup = (m) => {
        end();
        setTimeout(
          () =>
            reply({
              x: Math.min(m.clientX, x),
              y: Math.min(m.clientY, y),
              w: Math.abs(m.clientX - x),
              h: Math.abs(m.clientY - y),
              vw: innerWidth,
              vh: innerHeight,
            }),
          100,
        );
      };
    };
    return true;
  }
});
