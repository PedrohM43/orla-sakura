// Most sites reflow with the document. Fixed headers, chat launchers and
// full-screen app shells can instead use the raw viewport. Constrain those
// that actually cross a reserved edge, without moving any site DOM nodes,
// reading page text, or rewriting the site's inline styles.
export function pageInsets(beforeScan?: () => void) {
  const youtube = /(^|\.)youtube\.com$/.test(location.hostname);
  const search = /(^|\.)google\.(com|com\.br|pt)$/.test(location.hostname);
  const key =
    "data-orla-inset-" +
    crypto.getRandomValues(new Uint32Array(1))[0].toString(16);
  let marked: Element[] = [];
  let left = 0,
    toolbar = 0,
    footer = 0,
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
  let watchedBody: HTMLElement | null = null;
  function scan() {
    scheduled = 0;
    if (
      !watching ||
      document.hidden ||
      document.fullscreenElement ||
      !document.body
    )
      return;
    if (document.body !== watchedBody) {
      shells.disconnect();
      watchedBody = document.body;
      shells.observe(watchedBody, { childList: true });
    }
    clear();
    // Measure the unmodified site before applying width corrections. A
    // reading from the previous frame could observe our own min-width:0.
    beforeScan?.();
    const width = document.documentElement.clientWidth || innerWidth;
    const height = document.documentElement.clientHeight || innerHeight;
    if (width - left - right < 60) return;
    const candidates = new Set<Element>([document.body]);
    // A full-page app may be mounted after DOMContentLoaded. Include its
    // root even if an overlay, pointer-events or a scrolled list hides it.
    for (let i = 0; i < Math.min(document.body.children.length, 32); i++) {
      const child = document.body.children[i];
      if (
        child instanceof HTMLElement &&
        child.offsetWidth >= width - left - right
      )
        candidates.add(child);
    }
    const xs: number[] = [];
    if (left) xs.push(4, Math.round(left / 2), left - 2);
    if (right)
      xs.push(width - 5, width - Math.round(right / 2), width - right + 2);
    if (toolbar || footer)
      xs.push(
        Math.round(left + (width - left - right) / 2),
        left + 12,
        width - right - 12,
      );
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
      // Absolute children of a static body can be anchored to the initial
      // containing block, not to the margins of html. YouTube's ytd-app is
      // one such shell. Leave locally positioned descendants alone.
      const absolute = style.position === "absolute";
      const fluidChild =
        el.parentElement === document.body &&
        (style.position === "static" || style.position === "relative");
      const sticky = !!(toolbar || footer) && style.position === "sticky";
      const r = el.getBoundingClientRect();
      const shell =
        (fluidChild ||
          el === document.body ||
          absolute ||
          style.position === "fixed") &&
        r.width >= width - left - right - 1 &&
        r.height >= 36 &&
        r.left <= left + 2 &&
        r.right >= width - right - 2;
      if (
        (style.position !== "fixed" && !absolute && !fluidChild && !sticky) ||
        style.visibility !== "visible" ||
        style.translate !== "none" ||
        (absolute && el !== document.body && el.offsetParent !== document.body)
      )
        continue;
      // Preserve intentionally off-screen menus and transformed controls.
      if (
        r.width < 12 ||
        r.height < 8 ||
        r.right < 1 ||
        r.left > width - 1 ||
        (!shell &&
          (r.left < -3 || r.right > innerWidth + (fluidChild ? left : 0) + 3))
      )
        continue;
      if (
        style.transform !== "none" &&
        style.transform !== "matrix(1, 0, 0, 1, 0, 0)"
      )
        continue;
      const gap = Math.max(0, r.left),
        end = Math.max(0, width - r.right);
      const usable = width - left - right;
      const top = Number.parseFloat(style.top);
      const shiftTop =
        toolbar &&
        Number.isFinite(top) &&
        top >= 0 &&
        top < toolbar &&
        (style.position === "fixed" ||
          sticky ||
          (absolute && r.width >= width - 12)) &&
        r.top >= -1 &&
        r.top < toolbar &&
        r.width >= Math.min(usable * 0.46, 350);
      const bottom = Number.parseFloat(style.bottom);
      const shiftBottom =
        footer &&
        Number.isFinite(bottom) &&
        bottom >= 0 &&
        bottom < footer &&
        r.bottom > height - footer &&
        r.bottom <= height + 2 &&
        (style.position === "fixed" || sticky || (absolute && shell));
      const yRule =
        (shiftTop
          ? "top:" +
            (top + toolbar) +
            "px!important;max-height:calc(100dvh - " +
            (toolbar + footer) +
            "px)!important;"
          : "") +
        (shiftBottom ? "bottom:" + (bottom + footer) + "px!important;" : "");
      if (sticky) {
        if (yRule) {
          rules.push(
            `html:root:not(:fullscreen) [${key}="${marked.length}"]{${yRule}}`,
          );
          marked.push(el);
        }
        continue;
      }
      if (fluidChild) {
        if (r.width > usable + 1 && (shell || gap >= left - 1)) {
          rules.push(
            `html:root:not(:fullscreen) body > [${key}="${marked.length}"]{box-sizing:border-box!important;max-width:100%!important;min-width:0!important;${gap < left - 1 ? "margin-left:0!important;" : ""}}`,
          );
          marked.push(el);
        }
        continue;
      }
      const fits = gap >= left - 1 && end >= right - 1;
      if (fits && !yRule) continue;
      if (absolute && !shell && r.width < width - 12) continue;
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
          (absolute && ancestor.position !== "static") ||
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
        `html:root:not(:fullscreen) [${key}="${marked.length}"]{${yRule}${fits ? "" : size}box-sizing:border-box!important;max-width:${usable}px!important}`,
      );
      marked.push(el);
    }
    if (rules.length) {
      marked.forEach((el, i) => el.setAttribute(key, String(i)));
      fixed.replaceSync("@media screen {" + rules.join("") + "}");
    }
    // On the results page the Google logo is positioned outside the form.
    // Measure it *after* the fixed header has been inset, including after a
    // sticky transition. Move the complete search group, never just the logo
    // into the text field. Never inspect search terms or results.
    if (search && (left || right)) {
      const logo = document.querySelector("#logo, #searchform .logo");
      const form =
        logo?.closest("form") || document.querySelector("#searchform form");
      if (logo && form && form.contains(logo)) {
        const b = logo.getBoundingClientRect();
        const delta = Math.ceil(left + 12 - b.left);
        if (
          b.width > 0 &&
          b.height > 0 &&
          delta > 0 &&
          delta <= 240 &&
          !marked.includes(form)
        ) {
          const box = form.getBoundingClientRect();
          const max = Math.max(
            80,
            Math.floor(width - right - box.left - delta - 8),
          );
          rules.push(
            "html:root:not(:fullscreen) [" +
              key +
              '="' +
              marked.length +
              '"]{translate:' +
              delta +
              "px 0!important;min-width:0!important;max-width:" +
              max +
              "px!important}",
          );
          form.setAttribute(key, String(marked.length));
          marked.push(form);
          fixed.replaceSync("@media screen {" + rules.join("") + "}");
        }
      }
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
  // Observe only direct mounts. Animating a player, scrolling an infinite
  // feed and updating an app's children must not rescan the whole page.
  const shells = new MutationObserver((records) => {
    if (records.some((record) => record.addedNodes.length)) defer();
  });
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
    document.removeEventListener("DOMContentLoaded", defer);
    shells.disconnect();
    watchedBody = null;
    clear();
    for (const sheet of [base, fixed]) {
      const idx = document.adoptedStyleSheets.indexOf(sheet);
      if (idx >= 0) document.adoptedStyleSheets.splice(idx, 1);
    }
  }
  function set(a: number, b: number, c = 0, d = 0) {
    if (a + b + c + d === 0) {
      stop();
      return;
    }
    if (
      watching &&
      a === left &&
      b === right &&
      c === toolbar &&
      d === footer &&
      document.adoptedStyleSheets.includes(base) &&
      document.adoptedStyleSheets.includes(fixed)
    )
      return;
    left = a;
    right = b;
    toolbar = c;
    footer = d;
    if (!watching) {
      watching = true;
      window.addEventListener("load", defer);
      window.addEventListener("resize", defer);
      document.addEventListener("visibilitychange", defer);
      document.addEventListener("scrollend", later);
      document.addEventListener("click", later, true);
      document.addEventListener("DOMContentLoaded", defer);
    }
    for (const sheet of [base, fixed])
      if (!document.adoptedStyleSheets.includes(sheet))
        document.adoptedStyleSheets.push(sheet);
    base.replaceSync(`@media screen {
      html:root:not(:fullscreen) {
        ${left ? "margin-left:" + left + "px!important;" : ""}
        ${right ? "margin-right:" + right + "px!important;" : ""}
        ${toolbar ? "margin-top:" + toolbar + "px!important;scroll-padding-top:" + toolbar + "px!important;" : ""}
        ${footer ? "padding-bottom:" + footer + "px!important;scroll-padding-bottom:" + footer + "px!important;" : ""}
        max-width:calc(100% - ${left + right}px)!important;
        min-width:0!important;
        box-sizing:border-box!important
      }
      html:root:not(:fullscreen)>body {
        min-width:0!important;
        max-width:100%!important;
        box-sizing:border-box!important
      }
      ${search ? `html:root:not(:fullscreen) body :is(#searchform,#cnt,#main,#rcnt,#center_col,#appbar,#rso) {box-sizing:border-box!important;min-width:0!important;max-width:100%!important}` : ""}
      ${youtube ? watchLayout(left + right) : ""}
    }`);
    defer();
    later();
  }
  return { set, stop };
}

// YouTube chooses a minimum player size from the full viewport and aspect
// ratio. A 16:9 live stream can require a 1,221px row even on a page wider
// than the compact breakpoint. Size the row against the inset app instead:
// keep the site's own minimum where possible and leave room for the chat,
// the two outside margins and the gutter. Never crop a centered row.
function watchLayout(inset: number) {
  const watch = "html:root:not(:fullscreen) ytd-app ytd-watch-flexy";
  return `
  ${watch} #columns {
    box-sizing:border-box!important;width:100%!important;min-width:0!important
  }
  ${watch} #columns > #primary {
    min-width:min(var(--ytd-watch-flexy-min-player-width,640px),
      max(0px,100% - var(--ytd-watch-flexy-sidebar-min-width,320px)
        - 3 * var(--ytd-watch-flexy-horizontal-page-margin,16px)))!important
  }
  ${watch} #primary #player-container-outer {
    min-width:0!important;max-width:100%!important
  }
  @media (max-width:${1010 + inset}px) {
    ${watch} #columns {flex-wrap:wrap!important}
    ${watch} #columns > #primary {min-width:min(480px, 100% - 32px)!important}
    ${watch} #columns > #secondary {
      min-width:min(320px, 100% - 32px)!important;max-width:100%!important;
      box-sizing:border-box!important
    }
  }
  @media (max-width:${510 + inset}px) {
    ${watch} #above-the-fold #top-row {flex-wrap:wrap!important}
    ${watch} #above-the-fold :is(#owner,#actions,#description,#bottom-row),
    ${watch} :is(#chat-container,ytd-live-chat-frame),
    ${watch} yt-lockup-view-model {min-width:0!important;max-width:100%!important}
    ${watch} #above-the-fold :is(#owner,#actions),
    ${watch} #related,
    html:root:not(:fullscreen) ytd-app ytd-masthead > #container {
      overflow-x:auto!important;scrollbar-width:thin
    }
  }`;
}
