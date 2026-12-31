// A click in a WebView never reaches this document. Notify the host only
// for physical input on Chromium content. No keys, text or coordinates.
export function returnPageFocus(active: () => boolean) {
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !e.isTrusted ||
        !e.isPrimary ||
        document.hidden ||
        !active() ||
        !chrome.runtime?.id
      )
        return;
      void chrome.runtime
        .sendMessage({ cmd: "orla-page-focus" })
        .catch(() => {});
    },
    { capture: true, passive: true },
  );
}
