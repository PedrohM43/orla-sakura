// Most sites reflow with the document. Fixed headers, chat launchers and
// full-screen app shells can instead use the raw viewport. Constrain those
// that actually cross a reserved edge, without moving any site DOM nodes,
// reading page text, or rewriting the site's inline styles.
export function pageInsets() {
  const key =
    "data-orla-inset-" +
    crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
  let marked: Element[] = [];
  let left = 0,
    right = 0,
    scheduled = 0,
    delayed = 0;
  let watching = false;
  const base = new CSSStyleSheet(),
    fixed = new CSSStyleSheet();
  function clear() {
    for (const el of marked) el.removeAttribute(key);
    marked = [];
    fixed.replaceSync("");
  }
  function scan() {
    scheduled = 0;
    if (
      !watching ||
      document.hidden ||
      document.fullscreenElement ||
      !document.body
    )
      return;
    clear();
    const width = document.documentElement.clientWidth || innerWidth;
    const height = document.documentElement.clientHeight || innerHeight;
    if (width - left - right < 60) return;
    const candidates = new Set<Element>();
    const xs: number[] = [];
    if (left) xs.push(4, Math.round(left / 2), left - 2);
    if (right)
      xs.push(width - 5, width - Math.round(right / 2), width - right + 2);
    // A bounded hit test catches sticky site navigation and fixed side
    // controls even in large applications, without scanning the whole DOM.
    const ys = [
      6,
      Math.min(42, height / 5),
      height * 0.33,
      height * 0.53,
      height * 0.77,
      height - 46,
      height - 6,
    ];
    for (const x of xs)
      for (const y of ys) {
        for (const el of document.elementsFromPoint(x, y)) {
          if (
            el !== document.body &&
            el !== document.documentElement &&
            el.parentElement !== document.documentElement
          )
            candidates.add(el);
        }
      }
    const rules: string[] = [];
    for (const el of candidates) {
      if (
        !(el instanceof HTMLElement) ||
        el.matches("dialog:modal, :popover-open")
      )
        continue;
      const style = getComputedStyle(el);
      if (
        style.position !== "fixed" ||
        style.visibility !== "visible" ||
        style.translate !== "none"
      )
        continue;
      const r = el.getBoundingClientRect();
      // Preserve intentionally off-screen menus and transformed controls.
      if (
        r.width < 12 ||
        r.height < 8 ||
        r.right < 1 ||
        r.left > width - 1 ||
        r.left < -3 ||
        r.right > width + 3
      )
        continue;
      if (
        style.transform !== "none" &&
        style.transform !== "matrix(1, 0, 0, 1, 0, 0)"
      )
        continue;
      const gap = Math.max(0, r.left),
        end = Math.max(0, width - r.right);
      if (gap >= left - 1 && end >= right - 1) continue;
      // A transformed ancestor already supplies its own containing block.
      let within = false;
      for (
        let node = el.parentElement;
        node && node !== document.documentElement;
        node = node.parentElement
      ) {
        const ancestor = getComputedStyle(node);
        if (
          ancestor.transform !== "none" ||
          ancestor.filter !== "none" ||
          ancestor.position === "fixed" ||
          /paint|layout|strict|content/.test(ancestor.contain)
        ) {
          within = true;
          break;
        }
      }
      if (within) continue;
      const wide = r.width > width - left - right || (gap < 10 && end < 10);
      const anchor = gap <= end ? "left" : "right";
      const reserve = anchor === "left" ? left : right;
      const shift = reserve + Math.round(anchor === "left" ? gap : end);
      const usable = width - left - right;
      const size = wide
        ? "left:" +
          left +
          "px!important;right:" +
          right +
          "px!important;width:auto!important;min-width:0!important;"
        : anchor +
          ":" +
          Math.min(
            shift,
            width - r.width - (anchor === "left" ? right : left),
          ) +
          "px!important;" +
          (anchor === "left" ? "right" : "left") +
          ":auto!important;";
      rules.push(
        `html:root:not(:fullscreen) [${key}="${marked.length}"]{${size}box-sizing:border-box!important;max-width:${usable}px!important}`,
      );
      marked.push(el);
    }
    if (rules.length) {
      marked.forEach((el, i) => el.setAttribute(key, String(i)));
      fixed.replaceSync("@media screen {" + rules.join("") + "}");
    }
  }
  function defer() {
    if (!watching || scheduled || document.hidden) return;
    scheduled = requestAnimationFrame(scan);
  }
  function later() {
    if (!watching || delayed) return;
    delayed = window.setTimeout(() => {
      delayed = 0;
      defer();
    }, 260);
  }
  function stop() {
    if (!watching) return;
    watching = false;
    cancelAnimationFrame(scheduled);
    window.clearTimeout(delayed);
    scheduled = delayed = 0;
    window.removeEventListener("load", defer);
    window.removeEventListener("resize", defer);
    document.removeEventListener("visibilitychange", defer);
    document.removeEventListener("scrollend", later);
    document.removeEventListener("click", later, true);
    clear();
    for (const sheet of [base, fixed]) {
      const idx = document.adoptedStyleSheets.indexOf(sheet);
      if (idx >= 0) document.adoptedStyleSheets.splice(idx, 1);
    }
  }
  function set(a: number, b: number) {
    if (a + b === 0) {
      stop();
      return;
    }
    if (
      watching &&
      a === left &&
      b === right &&
      document.adoptedStyleSheets.includes(base)
    )
      return;
    left = a;
    right = b;
    if (!watching) {
      watching = true;
      window.addEventListener("load", defer);
      window.addEventListener("resize", defer);
      document.addEventListener("visibilitychange", defer);
      document.addEventListener("scrollend", later);
      document.addEventListener("click", later, true);
    }
    for (const sheet of [base, fixed])
      if (!document.adoptedStyleSheets.includes(sheet))
        document.adoptedStyleSheets.push(sheet);
    base.replaceSync(`@media screen {
      html:root:not(:fullscreen) {
        ${left ? "margin-left:" + left + "px!important;" : ""}
        ${right ? "margin-right:" + right + "px!important;" : ""}
        max-width:calc(100% - ${left + right}px)!important;
        box-sizing:border-box!important
      }
      html:root:not(:fullscreen)>body {
        max-width:100%!important;
        box-sizing:border-box!important
      }
    }`);
    defer();
    later();
  }
  return { set, stop };
}
